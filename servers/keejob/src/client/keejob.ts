import fs from "node:fs";
import path from "node:path";
import { appendApplicationRow, findReceiptsForJob } from "job-application-core";
import { LIMITS, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE, TTL } from "../config.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { assertLoggedIn, request } from "./http.js";
import { csrfToken, loadCookies } from "./session.js";
import {
  buildFormData,
  errorSentences,
  formErrors,
  formFieldSummary,
  parseForm,
  parseScreeningQuestions,
  type Overrides,
} from "../domain/forms.js";
import {
  parseApplicationsPage,
  parseCoverLettersPage,
  parseDocumentsPage,
  parseJobPage,
  parseProfileSummary,
  parseSearchPage,
  type ApplicationRecord,
  type CoverLetterRecord,
  type DocumentRecord,
  type JobCard,
  type JobDetail,
  type ProfileSummary,
} from "../domain/keejob.js";

const searchCache = new TtlCache<ReturnType<typeof parseSearchPage>>(100);
const jobCache = new TtlCache<JobDetail>(200);
const documentsCache = new TtlCache<DocumentRecord[]>(10);
const applicationsCache = new TtlCache<ApplicationRecord[]>(10);

export type ProfileSection =
  | "personal"
  | "professional"
  | "degree"
  | "experience"
  | "language"
  | "skill"
  | "further"
  | "document"
  | "cover_letter";

export function sectionUrl(section: ProfileSection, id?: number): string {
  const base = (() => {
    switch (section) {
      case "personal":
        return PATHS.personal;
      case "professional":
        return PATHS.professional;
      case "degree":
        return PATHS.degree;
      case "experience":
        return PATHS.experience;
      case "language":
        return PATHS.language;
      case "skill":
        return PATHS.skill;
      case "further":
        return PATHS.further;
      case "document":
        return id ? `${PATHS.documents}${id}/` : PATHS.newDocument;
      case "cover_letter":
        return id ? `${PATHS.coverLetters}${id}/` : PATHS.newCoverLetter;
    }
  })();
  if (id && section !== "document" && section !== "cover_letter") {
    return `${base}${id}/`;
  }
  return base;
}

export async function getProfile(): Promise<ProfileSummary> {
  const response = await request(`${SITE.origin}${PATHS.profileView}`);
  if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Profile returned ${response.status}.`);
  assertLoggedIn(response.body, response.finalUrl);
  return parseProfileSummary(response.body, response.finalUrl);
}

export async function getForm(section: ProfileSection, id?: number) {
  const url = `${SITE.origin}${sectionUrl(section, id)}`;
  const response = await request(url);
  if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Form returned ${response.status}.`);
  assertLoggedIn(response.body, response.finalUrl);
  const form = parseForm(response.body, response.finalUrl);
  return { url: response.finalUrl, form: formFieldSummary(form) };
}

export async function submitForm(
  section: ProfileSection,
  fields: Overrides,
  id?: number,
  filePath?: string,
): Promise<{ ok: boolean; final_url: string; errors: string[] }> {
  const url = `${SITE.origin}${sectionUrl(section, id)}`;
  const page = await request(url);
  assertLoggedIn(page.body, page.finalUrl);
  const form = parseForm(page.body, page.finalUrl);
  const fileField = form.fields.find((field) => field.type === "file")?.name;
  const file = filePath && fileField ? { field: fileField, path: filePath } : undefined;
  if (filePath && !fileField) throw new AppError("INVALID_INPUT", "This form has no file upload field.");
  const body = buildFormData(form, fields, file);
  const response = await request(form.action, {
    method: form.method as "POST",
    body,
    headers: { Referer: page.finalUrl },
  });
  const errors = formErrors(response.body);
  return {
    ok: errors.length === 0,
    final_url: response.finalUrl,
    errors,
  };
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  return documentsCache.getOrSet("documents", TTL.documents, async () => {
    const response = await request(`${SITE.origin}${PATHS.documents}`);
    if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Documents returned ${response.status}.`);
    assertLoggedIn(response.body, response.finalUrl);
    return parseDocumentsPage(response.body, response.finalUrl);
  });
}

export async function uploadDocument(args: {
  filePath: string;
  title: string;
  visibility?: "public" | "private";
  setMainCv?: boolean;
}): Promise<{ ok: true; document: DocumentRecord; set_main_cv: boolean }> {
  if (!fs.existsSync(args.filePath)) throw new AppError("INVALID_INPUT", `File not found: ${args.filePath}`);
  const result = await submitForm("document", {
    title: args.title,
    visibility: args.visibility === "private" ? "2" : "1",
    is_main_cv: Boolean(args.setMainCv),
  }, undefined, args.filePath);
  if (!result.ok) throw new AppError("FORM_REJECTED", result.errors.join(" | ") || "Document upload rejected.");
  documentsCache.clear();
  const docs = await listDocuments();
  const created = docs.find((doc) => doc.title === args.title) ?? docs[0];
  if (!created) throw new AppError("PARSE_FAILED", "Uploaded document not found in the list.");
  if (args.setMainCv) await setMainCv(created.id);
  return { ok: true, document: created, set_main_cv: Boolean(args.setMainCv) };
}

export async function setMainCv(documentId: number): Promise<{ ok: boolean }> {
  const cookies = loadCookies();
  const token = csrfToken(cookies);
  if (!token) throw new AppError("INVALID_INPUT", "No csrftoken cookie found.");
  const response = await request(`${SITE.origin}${PATHS.documents}${documentId}/main-cv/`, {
    method: "POST",
    headers: { "X-CSRFToken": token, Referer: `${SITE.origin}${PATHS.documents}` },
  });
  documentsCache.clear();
  return { ok: response.status >= 200 && response.status < 400 };
}

export async function listCoverLetters(): Promise<CoverLetterRecord[]> {
  const response = await request(`${SITE.origin}${PATHS.coverLetters}`);
  if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Cover letters returned ${response.status}.`);
  assertLoggedIn(response.body, response.finalUrl);
  return parseCoverLettersPage(response.body, response.finalUrl);
}

export async function createCoverLetter(title: string, content: string): Promise<CoverLetterRecord> {
  const safeTitle = title.slice(0, 50);
  const result = await submitForm("cover_letter", { title: safeTitle, content });
  if (!result.ok) throw new AppError("FORM_REJECTED", result.errors.join(" | ") || "Cover letter rejected.");
  const letters = await listCoverLetters();
  const created = letters.find((letter) => letter.title === safeTitle) ?? letters[0];
  if (!created) throw new AppError("PARSE_FAILED", "Cover letter was created but not found.");
  return created;
}

export async function searchJobs(args: { query?: string; page?: number; limit?: number }): Promise<{
  total: number;
  page: number;
  count: number;
  jobs: JobCard[];
}> {
  const page = Math.max(1, Math.trunc(args.page ?? 1));
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? LIMITS.defaultPageSize), 1), LIMITS.maxPageSize);
  const url = new URL(PATHS.search, SITE.origin);
  if (args.query?.trim()) url.searchParams.set("keywords", args.query.trim());
  if (page > 1) url.searchParams.set("page", String(page));
  const key = url.toString();
  const parsed = await searchCache.getOrSet(key, TTL.search, async () => {
    const response = await request(key);
    if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Search returned ${response.status}.`);
    assertLoggedIn(response.body, response.finalUrl);
    return parseSearchPage(response.body, response.finalUrl);
  });
  return { total: parsed.total, page, count: Math.min(limit, parsed.jobs.length), jobs: parsed.jobs.slice(0, limit) };
}

export async function getJob(idOrUrl: string | number): Promise<JobDetail> {
  const raw = String(idOrUrl);
  const url = /^\d+$/.test(raw) ? `${SITE.origin}${PATHS.job}/${raw}/` : raw;
  return jobCache.getOrSet(url, TTL.job, async () => {
    const response = await request(url);
    if (response.status === 404) throw new AppError("NOT_FOUND", `Job not found: ${url}`);
    if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Job returned ${response.status}.`);
    assertLoggedIn(response.body, response.finalUrl);
    return parseJobPage(response.body, response.finalUrl);
  });
}

function chooseDocuments(documents: DocumentRecord[]): DocumentRecord[] {
  const main = documents.filter((doc) => doc.main_cv);
  if (main.length) return main.slice(0, 1);
  // Prefer French "cv"/"Cv" over English "CV" when no main CV is set.
  const french = documents.filter((doc) => doc.title === "cv" || doc.title === "Cv");
  return (french.length ? french : documents).slice(0, 1);
}

function normalizeScreeningAnswer(value: string): string {
  const answer = value.trim().toLowerCase();
  if (["oui", "yes", "true", "vrai", "1"].includes(answer)) return "true";
  if (["non", "no", "false", "faux", "0"].includes(answer)) return "false";
  return value.trim();
}

export async function applyJob(args: {
  jobId: number;
  coverLetterContent: string;
  documentIds?: number[];
  mainCvId?: number;
  coverLetterId?: number;
  country?: string;
  region?: string;
  phone?: string;
  /** Field name (e.g. `screening_54`) -> "Oui"/"Non". A mandatory question left unanswered aborts before POST. */
  answers?: Record<string, string>;
}): Promise<{ ok: true; message: string; job: JobDetail; cover_letter: CoverLetterRecord; documents: number[]; receipt: { json: string; text: string } }> {
  // The job page is cached for TTL.job. After a submission that cache still said "not applied", so a second call
  // inside two minutes created another cover letter, posted the form again and wrote a second receipt and tracker
  // row (Acme Creative, 2026-11-19). Read the page fresh, and refuse when a receipt already exists.
  jobCache.clear();
  const job = await getJob(args.jobId);
  if (job.applied) {
    throw new AppError("ALREADY_APPLIED", `Keejob already shows an application for job ${job.id}.`);
  }
  // No `portal` filter: Keejob's own receipts carry no portal field and the folder is already Keejob-only.
  const existing = findReceiptsForJob({ dir: RECEIPT_DIR, jobId: job.id, jobUrl: job.url });
  if (existing.length > 0) {
    throw new AppError(
      "ALREADY_APPLIED",
      `A receipt already exists for Keejob job ${job.id} (${existing[0]._file}); nothing was submitted.`,
    );
  }
  if (job.closed) throw new AppError("JOB_CLOSED", `Job ${job.id} is closed.`);

  let coverLetter: CoverLetterRecord;
  if (args.coverLetterId) {
    const letters = await listCoverLetters();
    coverLetter = letters.find((letter) => letter.id === args.coverLetterId) ?? { id: args.coverLetterId, title: "Existing cover letter", url: null, updated: null };
  } else {
    coverLetter = await createCoverLetter(`Candidature - ${job.title}`.slice(0, 50), args.coverLetterContent);
  }

  const documents = await listDocuments();
  const selected = args.documentIds?.length
    ? documents.filter((doc) => args.documentIds!.includes(doc.id))
    : chooseDocuments(documents);
  if (!selected.length) throw new AppError("INVALID_INPUT", "No Keejob document/CV available to attach.");
  const mainCv = args.mainCvId ?? selected[0]?.id;
  if (!mainCv) throw new AppError("INVALID_INPUT", "No main CV selected.");

  const applyUrl = `${SITE.origin}${PATHS.apply}/${args.jobId}/postuler/`;
  const page = await request(applyUrl);
  if (page.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Apply page returned ${page.status}.`);
  assertLoggedIn(page.body, page.finalUrl);
  const form = parseForm(page.body, page.finalUrl);

  // Recruiter screening questions are mandatory radios with no default. Posting without them makes Django
  // re-render the form, which used to be reported as the useless "did not confirm the application".
  const screening = parseScreeningQuestions(page.body);
  const answerOverrides: Overrides = {};
  for (const [name, value] of Object.entries(args.answers ?? {})) {
    if (!form.fields.some((field) => field.name === name)) continue;
    answerOverrides[name] = normalizeScreeningAnswer(value);
  }
  const unanswered = screening.filter(
    (question) =>
      question.required &&
      !form.fields.some((field) => field.name === question.name && field.checked) &&
      answerOverrides[question.name] === undefined,
  );
  if (unanswered.length) {
    throw new AppError(
      "MISSING_ANSWERS",
      `Job ${job.id} asks ${unanswered.length} mandatory screening question(s); nothing was submitted: ` +
        unanswered
          .map((question) => `${question.name} "${question.question}" (${question.options.map((o) => o.label).join("/")})`)
          .join(" | "),
      { questions: unanswered },
    );
  }

  const overrides: Overrides = {
    country: args.country ?? "788",
    region: args.region ?? "Sousse",
    phone_numbers: args.phone ?? process.env.KEEJOB_PHONE ?? "",
    attachment_confirmation: "required",
    attached_docs: selected.map((doc) => String(doc.id)),
    main_cv: String(mainCv),
    attached_cover_letter: String(coverLetter.id),
    saved_cover_letter_content: args.coverLetterContent,
    ...answerOverrides,
  };
  const body = buildFormData(form, overrides);
  const response = await request(form.action, {
    method: "POST",
    body,
    headers: { Referer: page.finalUrl },
  });
  const text = response.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  // Success must be decided before errors: the confirmation page still carries page furniture that reads like a
  // validation message (the cookie banner's "Requis"), and judging errors first turned a real submission into a
  // reported failure with no receipt.
  const success = /candidature (a été )?envoy|merci pour votre candidature|votre candidature a bien été/i.test(text) ||
    /\/jobseeker\/(my-applications|applications\/\d+)\//.test(response.finalUrl) ||
    /Candidature envoyée/i.test(text);
  if (!success && /déjà postulé|déjà candidaté/i.test(text)) {
    throw new AppError("FORM_REJECTED", "You have already applied to this job.");
  }
  if (!success) {
    applicationsCache.clear();
    const today = new Date().toLocaleDateString("fr-FR");
    const apps = await listApplications();
    const found = apps.some(
      (app) =>
        app.title === job.title &&
        app.date === today &&
        (!job.company || app.company === job.company || app.company === "Entreprise anonyme"),
    );
    if (!found) {
      const reason = [...formErrors(response.body), ...errorSentences(response.body)].join(" | ");
      throw new AppError(
        "FORM_REJECTED",
        reason
          ? `Keejob did not confirm the application: ${reason}`
          : `Keejob did not confirm the application (HTTP ${response.status}, final URL ${response.finalUrl}).`,
      );
    }
  }
  const message = "Votre candidature a été envoyée";

  fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `${stamp}-job-${job.id}-${(job.company ?? "company").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 60)}`;
  const jsonPath = path.join(RECEIPT_DIR, `${base}.json`);
  const textPath = path.join(RECEIPT_DIR, `${base}.txt`);
  const receipt = {
    site: SITE.origin,
    job: { id: job.id, title: job.title, company: job.company, url: job.url },
    application: {
      submitted_at: new Date().toISOString(),
      status: "sent",
      message,
      cover_letter: { id: coverLetter.id, title: coverLetter.title },
      documents: selected.map((doc) => ({ id: doc.id, title: doc.title })),
      main_cv: mainCv,
      country: args.country ?? "788",
      region: args.region ?? "Sousse",
      phone: args.phone ?? process.env.KEEJOB_PHONE ?? "",
    },
  };
  fs.writeFileSync(jsonPath, JSON.stringify(receipt, null, 2), "utf8");
  fs.writeFileSync(textPath, [
    "KEEJOB APPLICATION RECEIPT",
    `Job: ${job.title}`,
    `Company: ${job.company ?? ""}`,
    `URL: ${job.url}`,
    `Applied: ${receipt.application.submitted_at}`,
    `Cover letter: ${coverLetter.title} (${coverLetter.id})`,
    `Documents: ${selected.map((doc) => `${doc.title} (${doc.id})`).join(", ")}`,
    `Main CV: ${mainCv}`,
    `Status: sent`,
  ].join("\n"), "utf8");
  applicationsCache.clear();
  jobCache.clear();
  try {
    appendApplicationRow({
      trackerPath: TRACKER_FILE,
      portal: "Keejob",
      company: job.company ?? "Entreprise anonyme",
      title: job.title,
      jobId: job.id,
      status: "submitted",
      receiptPath: jsonPath,
      appliedAt: receipt.application.submitted_at,
      url: job.url,
    });
  } catch {
    // A tracker write must never turn a confirmed application into an error.
  }
  return { ok: true, message, job, cover_letter: coverLetter, documents: selected.map((d) => d.id), receipt: { json: jsonPath, text: textPath } };
}

export async function listApplications(): Promise<ApplicationRecord[]> {
  return applicationsCache.getOrSet("applications", TTL.applications, async () => {
    const response = await request(`${SITE.origin}${PATHS.applications}`);
    if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Applications returned ${response.status}.`);
    assertLoggedIn(response.body, response.finalUrl);
    return parseApplicationsPage(response.body, response.finalUrl);
  });
}

export async function toggleFavorite(jobId: number, favorite?: boolean): Promise<{ ok: boolean; favorited: boolean }> {
  const job = await getJob(jobId);
  const target = favorite ?? !job.favorited;
  const action = target ? "add-to-favorites-htmx" : "remove-from-favorites-htmx";
  const cookies = loadCookies();
  const token = csrfToken(cookies);
  if (!token) throw new AppError("INVALID_INPUT", "No csrftoken cookie found.");
  const response = await request(`${SITE.origin}${PATHS.job}/${jobId}/${action}/`, {
    method: "POST",
    headers: { "X-CSRFToken": token, Referer: `${SITE.origin}${PATHS.job}/${jobId}/` },
  });
  jobCache.clear();
  return { ok: response.status >= 200 && response.status < 400, favorited: target };
}

export async function listFavorites(): Promise<JobCard[]> {
  const response = await request(`${SITE.origin}${PATHS.favorites}`);
  if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Favorites returned ${response.status}.`);
  assertLoggedIn(response.body, response.finalUrl);
  return parseSearchPage(response.body, response.finalUrl).jobs;
}

export async function getAccount(): Promise<{
  profile: ProfileSummary;
  documents: DocumentRecord[];
  cover_letters: CoverLetterRecord[];
  applications: ApplicationRecord[];
}> {
  const [profile, documents, coverLetters, applications] = await Promise.all([
    getProfile(),
    listDocuments(),
    listCoverLetters(),
    listApplications(),
  ]);
  return { profile, documents, cover_letters: coverLetters, applications };
}

export async function getSiteInfo(): Promise<{ site: string; total_jobs: number; logged_in: boolean }> {
  const response = await request(`${SITE.origin}${PATHS.search}`);
  if (response.status !== 200) throw new AppError("UPSTREAM_UNAVAILABLE", `Site returned ${response.status}.`);
  const parsed = parseSearchPage(response.body, response.finalUrl);
  return { site: SITE.origin, total_jobs: parsed.total, logged_in: /Déconnexion/i.test(response.body) };
}
