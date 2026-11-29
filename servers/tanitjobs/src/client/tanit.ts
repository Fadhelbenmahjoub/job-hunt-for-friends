import fs from "node:fs";
import path from "node:path";
import { appendApplicationRow } from "job-application-core";
import { LIMITS, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE, TTL } from "../config.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { assertLoggedIn, httpRequest } from "./http.js";
import {
  parseApplicationsPage,
  parseApplyForm,
  parseJobPage,
  parseProfilePage,
  parseSavedJobsPage,
  parseSearchPage,
  type ApplyForm,
  type JobCard,
  type JobDetail,
  type Profile,
} from "../domain/parse.js";

const searchCache = new TtlCache<ReturnType<typeof parseSearchPage>>(100);
const jobCache = new TtlCache<JobDetail>(200);
const formCache = new TtlCache<ApplyForm>(100);

export interface SearchArgs {
  query?: string;
  location?: string;
  radius?: number;
  listingType?: string;
  page?: number;
  limit?: number;
}

export async function searchJobs(args: SearchArgs = {}): Promise<{
  total: number;
  page: number;
  count: number;
  cards: JobCard[];
  search_id: string | null;
  has_next: boolean;
}> {
  const page = Math.max(1, Math.trunc(args.page ?? 1));
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? LIMITS.defaultPageSize), 1), LIMITS.maxPageSize);
  const query = args.query?.trim() ?? "";
  const location = args.location?.trim() ?? "";
  const listingType = args.listingType ?? "Job";
  const radius = args.radius ?? 50;

  const firstUrl = new URL(PATHS.search, SITE.origin);
  if (query) firstUrl.searchParams.set("keywords[all_words]", query);
  if (location) firstUrl.searchParams.set("GooglePlace[location][value]", location);
  if (query || location) {
    firstUrl.searchParams.set("listing_type[equal]", listingType);
    firstUrl.searchParams.set("action", "search");
    firstUrl.searchParams.set("GooglePlace[location][radius]", String(radius));
  }

  const firstKey = firstUrl.toString();
  let first = searchCache.get(firstKey);
  if (!first) {
    const response = await httpRequest(firstKey);
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs search returned ${response.status}.`);
    }
    assertLoggedIn(response.body, response.finalUrl);
    first = parseSearchPage(response.body, response.finalUrl);
    searchCache.set(firstKey, first, TTL.search);
  }

  let parsed = first;
  if (page > 1) {
    if (!first.searchId) {
      throw new AppError("PARSE_FAILED", "TanitJobs did not return a searchId for pagination.");
    }
    const pageUrl = new URL(PATHS.search, SITE.origin);
    pageUrl.searchParams.set("searchId", first.searchId);
    pageUrl.searchParams.set("action", "search");
    pageUrl.searchParams.set("page", String(page));
    const key = pageUrl.toString();
    const cached = searchCache.get(key);
    if (cached) {
      parsed = cached;
    } else {
      const response = await httpRequest(key);
      if (response.status !== 200) {
        throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs search page ${page} returned ${response.status}.`);
      }
      assertLoggedIn(response.body, response.finalUrl);
      parsed = parseSearchPage(response.body, response.finalUrl);
      parsed.page = page;
      searchCache.set(key, parsed, TTL.search);
    }
  }

  return {
    total: parsed.total,
    page,
    count: Math.min(limit, parsed.cards.length),
    cards: parsed.cards.slice(0, limit),
    search_id: parsed.searchId,
    has_next: parsed.has_next || parsed.cards.length >= limit,
  };
}

export async function getJob(idOrUrl: string | number): Promise<JobDetail> {
  const raw = String(idOrUrl);
  const url = /^\d+$/.test(raw) ? `${SITE.origin}${PATHS.job}/${raw}/` : raw;
  return jobCache.getOrSet(url, TTL.job, async () => {
    const response = await httpRequest(url);
    if (response.status === 404) throw new AppError("NOT_FOUND", `TanitJobs job not found: ${url}`);
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs job returned ${response.status}.`);
    }
    assertLoggedIn(response.body, response.finalUrl);
    return parseJobPage(response.body, response.finalUrl);
  });
}

export async function getApplyForm(jobId: number): Promise<ApplyForm> {
  const key = `apply:${jobId}`;
  return formCache.getOrSet(key, TTL.applyForm, async () => {
    const url = `${SITE.origin}${PATHS.apply}?listing_id=${jobId}&ajaxRelocate=1`;
    const response = await httpRequest(url);
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs apply form returned ${response.status}.`);
    }
    assertLoggedIn(response.body, response.finalUrl);
    return parseApplyForm(response.body, response.finalUrl);
  });
}

function mimeFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".doc") return "application/msword";
  if (ext === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "application/octet-stream";
}

function safeFilePart(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
}

function writeReceipt(
  job: JobDetail,
  form: ApplyForm,
  message: string,
  comments: string,
  answers: Record<string, string>,
): { json: string; text: string } {
  fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `${stamp}-job-${job.id}-${safeFilePart(job.company ?? "company")}`;
  const jsonPath = path.join(RECEIPT_DIR, `${base}.json`);
  const textPath = path.join(RECEIPT_DIR, `${base}.txt`);
  const receipt = {
    site: SITE.origin,
    job: {
      id: job.id,
      title: job.title,
      company: job.company,
      url: job.url,
      location: job.location,
      apply_url: job.apply_url,
    },
    application: {
      submitted_at: new Date().toISOString(),
      status: "sent",
      response: message,
      name: form.name,
      email: form.email,
      phone: form.phone,
      resume_id: form.resumes.find((resume) => resume.selected)?.id ?? form.resumes[0]?.id ?? null,
      resume_label: form.resumes.find((resume) => resume.selected)?.label ?? form.resumes[0]?.label ?? null,
      comments,
      answers,
    },
  };
  fs.writeFileSync(jsonPath, JSON.stringify(receipt, null, 2), "utf8");
  fs.writeFileSync(
    textPath,
    [
      "TANITJOBS APPLICATION RECEIPT",
      `Job: ${job.title}`,
      `Company: ${job.company ?? ""}`,
      `Job URL: ${job.url}`,
      `Applied: ${receipt.application.submitted_at}`,
      `Name: ${form.name}`,
      `Email: ${form.email}`,
      `Phone: ${form.phone}`,
      `Resume: ${receipt.application.resume_label ?? receipt.application.resume_id ?? ""}`,
      `Status: sent`,
      `Response: ${message}`,
      "",
      "Cover letter:",
      comments,
      "",
      "Employer answers:",
      ...Object.entries(answers).map(([key, value]) => `${key}: ${value}`),
    ].join("\n"),
    "utf8",
  );
  return { json: jsonPath, text: textPath };
}

export async function applyJob(args: {
  jobId: number;
  comments: string;
  resumeId?: number;
  cvPath?: string;
  answers?: Record<string, string>;
}): Promise<{
  ok: true;
  message: string;
  job: JobDetail;
  form: ApplyForm;
  receipt: { json: string; text: string };
}> {
  const job = await getJob(args.jobId);
  if (job.expired) throw new AppError("JOB_EXPIRED", `Job ${job.id} is expired.`);
  if (job.applied) throw new AppError("ALREADY_APPLIED", `Already applied to job ${job.id}.`);

  const form = await getApplyForm(args.jobId);
  if (form.error) {
    throw new AppError(/d[ée]j[àa]\s+postul/i.test(form.error) ? "ALREADY_APPLIED" : "APPLICATION_REJECTED", form.error);
  }
  const selectedResume =
    args.resumeId ?? form.resumes.find((resume) => resume.selected)?.id ?? form.resumes[0]?.id;
  if (!selectedResume) throw new AppError("APPLICATION_REJECTED", "No CV/resume is available on the account.");
  if (!form.email) throw new AppError("APPLICATION_REJECTED", "TanitJobs apply form does not contain an email.");
  const answers = args.answers ?? {};
  const missing = form.questions.filter(
    (question) => question.required && !(answers[question.name] ?? "").trim(),
  );
  if (missing.length > 0) {
    throw new AppError(
      "APPLICATION_REJECTED",
      `Missing required employer answers: ${missing.map((question) => question.label).join(" | ")}`,
    );
  }

  const data = new FormData();
  data.append("is_data_submitted", "1");
  data.append("listing_id", String(args.jobId));
  data.append("id_resume", String(selectedResume));
  data.append("name", form.name);
  data.append("email", form.email);
  data.append("phone", form.phone);
  data.append("comments", args.comments.slice(0, LIMITS.maxCommentsChars));
  for (const [name, value] of Object.entries(answers)) {
    data.append(name, value);
  }
  if (args.cvPath) {
    if (!fs.existsSync(args.cvPath)) {
      throw new AppError("INVALID_INPUT", `CV file not found: ${args.cvPath}`);
    }
    const buffer = fs.readFileSync(args.cvPath);
    data.append("file_tmp", new Blob([buffer], { type: mimeFor(args.cvPath) }), path.basename(args.cvPath));
  }

  const response = await httpRequest(form.action, {
    method: "POST",
    body: data,
  });
  if (response.status !== 200) {
    throw new AppError("APPLICATION_REJECTED", `TanitJobs apply POST returned ${response.status}.`);
  }

  const successMatch = /Votre demande a\s*[ée]t[ée] envoy[ée]/i.exec(response.body);
  if (successMatch) {
    const message = successMatch[0];
    const receipt = writeReceipt(job, form, message, args.comments, answers);
    // One normalized tracker row per submission, so the shared tracker stays
    // complete without a manual follow-up step.
    try {
      appendApplicationRow({
        trackerPath: TRACKER_FILE,
        portal: "TanitJobs",
        company: job.company ?? "Entreprise anonyme",
        title: job.title,
        jobId: job.id,
        status: "submitted",
        receiptPath: receipt.json,
        appliedAt: new Date().toISOString(),
        url: job.url,
      });
    } catch {
      // A tracker write must never turn a confirmed application into an error.
    }
    jobCache.clear();
    formCache.clear();
    return { ok: true, message, job, form, receipt };
  }

  const $text = response.body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (/d[ée]j[àa] postul/i.test($text)) {
    throw new AppError("ALREADY_APPLIED", "TanitJobs says you already applied to this job.");
  }
  const errorMatch = /(erreur[^.]{0,200}|obligatoire[^.]{0,200}|impossible[^.]{0,200})/i.exec($text);
  throw new AppError("APPLICATION_REJECTED", errorMatch?.[0] ?? "TanitJobs did not confirm the application.");
}

export async function listApplications(): Promise<ReturnType<typeof parseApplicationsPage>> {
  const response = await httpRequest(`${SITE.origin}${PATHS.applications}`);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs applications returned ${response.status}.`);
  }
  assertLoggedIn(response.body, response.finalUrl);
  return parseApplicationsPage(response.body);
}

export async function getProfile(): Promise<Profile> {
  const [profileResponse, resumeResponse] = await Promise.all([
    httpRequest(`${SITE.origin}${PATHS.profile}`),
    httpRequest(`${SITE.origin}${PATHS.resume}`),
  ]);
  assertLoggedIn(profileResponse.body, profileResponse.finalUrl);
  const profile = parseProfilePage(profileResponse.body);
  const resume = parseProfilePage(resumeResponse.body);
  return {
    ...profile,
    application_count: profile.application_count ?? resume.application_count,
    resume_id: profile.resume_id ?? resume.resume_id,
    resume_url: resume.resume_url ?? profile.resume_url,
    tanit_resume_url: resume.tanit_resume_url ?? profile.tanit_resume_url,
    form_token: profile.form_token ?? resume.form_token,
  };
}

export async function toggleSavedJob(jobId: number): Promise<{ saved: boolean }> {
  const data = new FormData();
  data.append("action", "toggle");
  data.append("listing_id", String(jobId));
  const response = await httpRequest(`${SITE.origin}${PATHS.savedJobs}`, {
    method: "POST",
    body: data,
  });
  try {
    const parsed = JSON.parse(response.body) as { success?: boolean; saved?: boolean; need_login?: boolean };
    if (parsed.need_login) {
      throw new AppError("SESSION_EXPIRED", "TanitJobs session is not authenticated.");
    }
    if (!parsed.success) {
      throw new AppError("APPLICATION_REJECTED", "TanitJobs did not toggle the saved job.");
    }
    return { saved: Boolean(parsed.saved) };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("PARSE_FAILED", "TanitJobs save endpoint returned invalid JSON.");
  }
}

export async function listSavedJobs(): Promise<ReturnType<typeof parseSavedJobsPage>> {
  const response = await httpRequest(`${SITE.origin}${PATHS.savedJobs}`);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs saved jobs returned ${response.status}.`);
  }
  assertLoggedIn(response.body, response.finalUrl);
  return parseSavedJobsPage(response.body, response.finalUrl);
}

export async function getSiteInfo(): Promise<{
  site: string;
  name: string;
  description: string;
  total_jobs: number;
  logged_in: boolean;
}> {
  const response = await httpRequest(`${SITE.origin}${PATHS.search}`);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs returned ${response.status}.`);
  }
  const parsed = parseSearchPage(response.body, response.finalUrl);
  return {
    site: SITE.origin,
    name: SITE.name,
    description: SITE.description,
    total_jobs: parsed.total,
    logged_in: /Déconnexion|Mon compte/i.test(response.body),
  };
}
