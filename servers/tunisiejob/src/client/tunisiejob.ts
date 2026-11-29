import fs from "node:fs";
import {
  AppError,
  appendApplicationRow,
  findReceiptsForJob,
  hashFile,
  nowIso,
  writeReceipt,
} from "job-application-core";
import {
  AVAILABILITY,
  CV_FILE,
  DEGREES,
  LIMITS,
  PATHS,
  PROFILE_FIELDS,
  RECEIPT_DIR,
  SITE,
  TRACKER_FILE,
  TTL,
} from "../config.js";
import { TtlCache } from "../util/cache.js";
import {
  assertSession,
  csrfFromPage,
  csrfToken,
  getJson,
  hasSession,
  request,
  saveCookies,
} from "./http.js";
import {
  parseApplicationsPage,
  parseApplyPage,
  parseJobId,
  parseJobPage,
  parseProfilePage,
  parseSearchPage,
  type ApplicationRow,
  type ApplyForm,
  type JobCard,
  type JobDetail,
  type Profile,
} from "../domain/parse.js";

const searchCache = new TtlCache<ReturnType<typeof parseSearchPage>>(100);
const jobCache = new TtlCache<JobDetail>(200);
const formCache = new TtlCache<ApplyForm>(100);
const optionsCache = new TtlCache<unknown>(8);

export interface SearchArgs {
  query?: string;
  location?: string;
  contract?: string;
  industry?: string;
  sort?: "recent" | "company" | "salary";
  page?: number;
  limit?: number;
  internalOnly?: boolean;
}

export async function searchJobs(args: SearchArgs = {}): Promise<{
  total: number;
  page: number;
  count: number;
  cards: JobCard[];
  internal_count: number;
  has_next: boolean;
}> {
  const page = Math.max(1, Math.trunc(args.page ?? 1));
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? LIMITS.defaultPageSize), 1), LIMITS.maxPageSize);
  const url = new URL(PATHS.search, SITE.origin);
  if (args.query?.trim()) url.searchParams.set("q", args.query.trim());
  if (args.location?.trim()) url.searchParams.set("location", args.location.trim());
  if (args.contract?.trim()) url.searchParams.set("contract", args.contract.trim());
  if (args.industry?.trim()) url.searchParams.set("industry", args.industry.trim());
  if (args.sort) url.searchParams.set("sort", args.sort);
  if (page > 1) url.searchParams.set("page", String(page));

  const key = url.toString();
  const parsed = await searchCache.getOrSet(key, TTL.search, async () => {
    const response = await request(`${url.pathname}${url.search}`);
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob search returned ${response.status}.`);
    }
    return parseSearchPage(response.body, response.finalUrl);
  });

  const filtered = args.internalOnly ? parsed.cards.filter((card) => card.internal) : parsed.cards;
  return {
    total: parsed.total,
    page,
    count: Math.min(limit, filtered.length),
    cards: filtered.slice(0, limit),
    internal_count: parsed.cards.filter((card) => card.internal).length,
    has_next: Boolean(parsed.next_page) || parsed.cards.length >= 20,
  };
}

export async function getJob(idOrUrl: string): Promise<JobDetail> {
  const raw = String(idOrUrl).trim();
  let url: string;
  if (/^https?:\/\//i.test(raw)) url = raw;
  else if (/^[0-9a-f]{20,}$/i.test(raw)) url = `${SITE.origin}${PATHS.job(raw)}`;
  else if (/^[a-z0-9.-]+:\d+$/i.test(raw)) {
    throw new AppError(
      "INVALID_INPUT",
      "External offers need their full TunisieJob URL (they embed a source slug): pass `url` instead of `id`.",
    );
  } else {
    throw new AppError("INVALID_INPUT", `Not a TunisieJob job id or URL: ${raw}`);
  }

  return jobCache.getOrSet(url, TTL.job, async () => {
    const response = await request(url);
    if (response.status === 404) throw new AppError("NOT_FOUND", `TunisieJob job not found: ${url}`);
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob job returned ${response.status}.`);
    }
    return parseJobPage(response.body, response.finalUrl);
  });
}

export async function getApplyForm(jobId: string): Promise<ApplyForm> {
  assertSession();
  const job = await getJob(jobId);
  if (!job.internal) {
    throw new AppError(
      "EXTERNAL_APPLICATION",
      `Job ${job.id} is hosted on ${job.source_label ?? job.source}. Apply on ${job.external_url ?? "the source site"}.`,
    );
  }
  return formCache.getOrSet(`apply:${jobId}`, TTL.applyForm, async () => {
    const response = await request(PATHS.apply(jobId));
    if (response.status !== 200) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob apply form returned ${response.status}.`);
    }
    if (/\/login\//.test(response.finalUrl)) {
      throw new AppError("SESSION_EXPIRED", "TunisieJob redirected the apply form to the login page.");
    }
    const parsed = parseApplyPage(response.body, response.finalUrl);
    if (!parsed.has_cover_letter_field) {
      throw new AppError(
        "APPLICATION_REJECTED",
        "The apply page has no cover-letter field: the offer is probably closed or the session is stale.",
      );
    }
    return parsed;
  });
}

export interface ApplyArgs {
  jobId: string;
  coverLetter: string;
  dryRun?: boolean;
  answers?: Record<string, string>;
}

export async function applyJob(args: ApplyArgs): Promise<{
  ok: true;
  dry_run: boolean;
  message: string;
  job: JobDetail;
  form: ApplyForm;
  receipt?: { json: string; text: string; json_sha256: string; text_sha256: string };
  tracker?: { appended: boolean; reason?: string };
}> {
  assertSession();
  const coverLetter = args.coverLetter.replace(/\r\n/g, "\n").trim();
  if (coverLetter.length < LIMITS.minCoverLetterChars) {
    throw new AppError(
      "INVALID_INPUT",
      `Cover letter needs at least ${LIMITS.minCoverLetterChars} characters.`,
    );
  }
  const job = await getJob(args.jobId);
  if (!job.internal) {
    throw new AppError(
      "EXTERNAL_APPLICATION",
      `Job ${job.id} is hosted on ${job.source_label ?? job.source}. Apply on ${job.external_url ?? "the source site"}.`,
    );
  }
  if (job.expired) throw new AppError("JOB_EXPIRED", `Job ${job.id} expired (${job.valid_through ?? "date unknown"}).`);
  if (job.applied) throw new AppError("ALREADY_APPLIED", `TunisieJob already shows an application for job ${job.id}.`);

  const existing = findReceiptsForJob({
    dir: RECEIPT_DIR,
    portal: "tunisiejob",
    jobId: job.id,
    jobUrl: job.url,
  });
  if (existing.length > 0) {
    throw new AppError(
      "ALREADY_APPLIED",
      `A receipt already exists for job ${job.id}: ${existing[0]._file}`,
    );
  }

  const form = await getApplyForm(args.jobId);
  if (args.dryRun) {
    return {
      ok: true,
      dry_run: true,
      message: "Dry run: the form is filled in memory, nothing was posted.",
      job,
      form,
    };
  }

  const payload = new URLSearchParams({
    csrfmiddlewaretoken: form.token || csrfToken() || "",
    cover_letter: coverLetter.slice(0, LIMITS.maxCoverLetterChars),
    ...(args.answers ?? {}),
  });

  const response = await request(PATHS.apply(args.jobId), { method: "POST", form: payload });
  if (response.status === 403) {
    throw new AppError("FORM_REJECTED", "TunisieJob rejected the CSRF token (403). Retry after refreshing the session.");
  }
  if (response.status !== 200) {
    throw new AppError("APPLICATION_REJECTED", `TunisieJob apply POST returned ${response.status}.`);
  }

  const pageText = response.body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
  const already = /d\S*j\S*\s+(?:postul|envoy)|candidature\s+d\S*j\S*\s+envoy/i.exec(pageText);
  const success = /candidature\s+envoy\S*e|votre candidature a \S*t\S* envoy\S*e|postulation r\S*ussie/i.exec(pageText);
  if (!success) {
    if (already) throw new AppError("ALREADY_APPLIED", "TunisieJob says an application already exists.");
    const errorMatch = /(erreur[^.]{0,160}|obligatoire[^.]{0,160}|requis[^.]{0,160}|invalide[^.]{0,160})/i.exec(pageText);
    throw new AppError(
      "APPLICATION_REJECTED",
      errorMatch?.[0]?.trim() ?? "TunisieJob did not confirm the application.",
    );
  }

  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: "tunisiejob",
    site: SITE.origin,
    job: {
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      url: job.url,
    },
    application: {
      submitted_at: nowIso(),
      status: "submitted",
      response: success[0],
      applicant: form.applicant,
      cover_letter: coverLetter,
      answers: args.answers ?? {},
      cv_file: CV_FILE,
      cv_sha256: hashFile(CV_FILE),
      profile_cv: "generated-from-profile",
    },
    textLines: [
      `Applicant: ${form.applicant.name ?? ""} <${form.applicant.email ?? ""}>`,
      `Phone: ${form.applicant.phone ?? ""}`,
      `Source: TunisieJob internal apply form`,
      "",
      "Cover letter:",
      coverLetter,
    ],
  });

  let tracker: { appended: boolean; reason?: string } = { appended: false, reason: "not attempted" };
  try {
    const row = appendApplicationRow({
      trackerPath: TRACKER_FILE,
      portal: "TunisieJob",
      company: job.company ?? "Entreprise anonyme",
      title: job.title,
      jobId: job.id,
      status: "submitted",
      receiptPath: receipt.json,
      appliedAt: nowIso(),
      url: job.url,
    });
    tracker = { appended: row.appended, reason: row.reason };
  } catch (error) {
    tracker = { appended: false, reason: error instanceof Error ? error.message : String(error) };
  }

  jobCache.clear();
  formCache.clear();
  searchCache.clear();
  return {
    ok: true,
    dry_run: false,
    message: success[0],
    job,
    form,
    receipt: {
      json: receipt.json,
      text: receipt.text,
      json_sha256: receipt.json_sha256,
      text_sha256: receipt.text_sha256,
    },
    tracker,
  };
}

export async function listApplications(): Promise<{
  total: number | null;
  count: number;
  rows: ApplicationRow[];
}> {
  assertSession();
  const response = await request(PATHS.applications);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob applications page returned ${response.status}.`);
  }
  if (/\/login\//.test(response.finalUrl)) {
    throw new AppError("SESSION_EXPIRED", "TunisieJob redirected to the login page.");
  }
  const parsed = parseApplicationsPage(response.body, response.finalUrl);
  return { total: parsed.total, count: parsed.rows.length, rows: parsed.rows.slice(0, LIMITS.maxApplications) };
}

export async function getProfile(): Promise<Profile & { logged_in: boolean }> {
  assertSession();
  const response = await request(`${PATHS.profile}?t=${Date.now()}`);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob profile page returned ${response.status}.`);
  }
  if (/\/login\//.test(response.finalUrl)) {
    throw new AppError("SESSION_EXPIRED", "TunisieJob redirected the profile to the login page.");
  }
  const profile = parseProfilePage(response.body, response.finalUrl);
  if (!profile.governorate && profile.location) {
    profile.governorate = await governorateOf(profile.location);
  }
  return { ...profile, logged_in: true };
}

export interface ProfileUpdate {
  fields?: Partial<Record<(typeof PROFILE_FIELDS)[number], string | number>>;
  skills?: string[];
  experiences?: Array<{
    title: string;
    company: string;
    start?: string;
    end?: string;
    description?: string;
  }>;
  education?: Array<{ degree: string; school: string; year?: string; field?: string }>;
  certificates?: string[];
}

function validateMonth(value: string, label: string): string {
  if (!value) return "";
  if (!/^\d{4}-\d{2}$/.test(value)) {
    throw new AppError("INVALID_INPUT", `${label} must be YYYY-MM, got "${value}".`);
  }
  return value;
}

interface LocationEntry {
  delegation: string;
  localite: string;
  cp: string;
}

async function locationMap(): Promise<Record<string, LocationEntry[]>> {
  return (await optionsCache.getOrSet("locations", TTL.options, () =>
    getJson<Record<string, LocationEntry[]>>(PATHS.locationsApi),
  )) as Record<string, LocationEntry[]>;
}

/** The governorate is not rendered: it is derived in JS from the saved locality. */
async function governorateOf(location: string): Promise<string> {
  if (!location) return "";
  try {
    const all = await locationMap();
    const needle = location.toLowerCase();
    for (const [name, entries] of Object.entries(all)) {
      if (entries.some((entry) => entry.localite.toLowerCase() === needle)) return name;
    }
  } catch {
    // Best effort: an unreachable reference endpoint must not break a read.
  }
  return "";
}

async function assertLocality(governorate: string, location: string): Promise<void> {
  if (!governorate || !location) return;
  const all = await locationMap();
  const key = Object.keys(all).find((name) => name.toLowerCase() === governorate.toLowerCase());
  if (!key) {
    throw new AppError(
      "INVALID_INPUT",
      `Unknown governorate "${governorate}". Use get_profile_options to list the accepted names.`,
    );
  }
  const localities = all[key].map((entry) => entry.localite);
  if (!localities.some((entry) => entry.toLowerCase() === location.toLowerCase())) {
    const hint = localities
      .filter((entry) => entry.toLowerCase().includes(location.toLowerCase().split(/\s+/)[0] ?? ""))
      .slice(0, 6);
    throw new AppError(
      "INVALID_INPUT",
      `"${location}" is not a ${key} locality.${hint.length > 0 ? ` Did you mean: ${hint.join(", ")}?` : ""}`,
    );
  }
}

export async function updateProfile(update: ProfileUpdate): Promise<{
  ok: true;
  before: Profile;
  after: Profile;
  changed: string[];
}> {
  assertSession();
  const page = await csrfFromPage(PATHS.profile);
  const before = parseProfilePage(page.html, page.finalUrl);
  if (!before.governorate && before.location) {
    before.governorate = await governorateOf(before.location);
  }

  const fields = update.fields ?? {};
  const merged: Record<string, string> = {};
  for (const name of PROFILE_FIELDS) {
    const incoming = fields[name];
    merged[name] = incoming === undefined || incoming === null ? "" : String(incoming).trim();
  }
  if (merged.availability && !(merged.availability in AVAILABILITY)) {
    throw new AppError(
      "INVALID_INPUT",
      `availability must be one of: ${Object.keys(AVAILABILITY).join(", ")}`,
    );
  }
  if (merged.phone && !/^\d{8}$/.test(merged.phone)) {
    throw new AppError("INVALID_INPUT", "phone must be exactly 8 digits (Tunisian number without +216).");
  }

  const governorate = merged.governorate || before.governorate;
  const location = merged.location || before.location;
  await assertLocality(governorate, location);

  const payload: Record<string, string> = {
    csrfmiddlewaretoken: page.token,
    first_name: merged.first_name || before.first_name,
    last_name: merged.last_name || before.last_name,
    email: before.email,
    phone_country_code: merged.phone_country_code || before.phone_country_code || "+216",
    phone: merged.phone || before.phone,
    governorate,
    location,
    experience_years: merged.experience_years || before.experience_years || "0",
    desired_position: merged.desired_position || before.desired_position,
    desired_salary: merged.desired_salary || before.desired_salary,
    availability: merged.availability || before.availability || "negotiable",
  };

  const skills = update.skills ?? before.skills;
  if (skills.length > LIMITS.maxSkills) {
    throw new AppError("INVALID_INPUT", `At most ${LIMITS.maxSkills} skills can be saved.`);
  }
  payload.skills = JSON.stringify(skills);

  const experiences = update.experiences ?? before.experiences;
  experiences.forEach((experience, index) => {
    payload[`exp_title_${index}`] = experience.title;
    payload[`exp_company_${index}`] = experience.company;
    payload[`exp_start_${index}`] = validateMonth(experience.start ?? "", "exp_start");
    payload[`exp_end_${index}`] = validateMonth(experience.end ?? "", "exp_end");
    payload[`exp_description_${index}`] = experience.description ?? "";
  });

  const education = update.education ?? before.education;
  education.forEach((entry, index) => {
    if (entry.degree && !(DEGREES as readonly string[]).includes(entry.degree)) {
      throw new AppError("INVALID_INPUT", `Unknown degree "${entry.degree}". Use: ${DEGREES.join(", ")}`);
    }
    payload[`edu_degree_${index}`] = entry.degree;
    payload[`edu_school_${index}`] = entry.school;
    payload[`edu_year_${index}`] = entry.year ?? "";
    payload[`edu_field_${index}`] = entry.field ?? "";
  });

  const certificates = update.certificates ?? before.certificates;
  certificates.forEach((certificate, index) => {
    payload[`cert_name_${index}`] = certificate;
  });

  const response = await request(PATHS.profile, { method: "POST", form: payload });
  if (response.status !== 200) {
    throw new AppError("FORM_REJECTED", `TunisieJob profile save returned ${response.status}.`);
  }

  // TunisieJob serves the profile page from a short-lived cache. Without a
  // cache-buster the read-after-write returns the pre-save state and every
  // update looks like a no-op.
  const afterResponse = await request(`${PATHS.profile}?t=${Date.now()}`);
  const after = parseProfilePage(afterResponse.body, afterResponse.finalUrl);
  if (!after.governorate && after.location) {
    after.governorate = await governorateOf(after.location);
  }
  const changed: string[] = [];
  for (const name of PROFILE_FIELDS) {
    if (after[name] !== before[name]) changed.push(`${name}:${before[name] || "∅"}->${after[name] || "∅"}`);
  }
  if (after.completion !== before.completion) changed.push(`completion:${before.completion}->${after.completion}`);
  if (JSON.stringify(after.skills) !== JSON.stringify(before.skills)) changed.push("skills");
  if (JSON.stringify(after.experiences) !== JSON.stringify(before.experiences)) changed.push("experiences");
  if (JSON.stringify(after.education) !== JSON.stringify(before.education)) changed.push("education");
  if (JSON.stringify(after.certificates) !== JSON.stringify(before.certificates)) changed.push("certificates");
  return { ok: true, before, after, changed };
}

export interface ProfileOptions {
  governorates: string[];
  localities: Record<string, string[]>;
  availability: Record<string, string>;
  degrees: readonly string[];
}

export async function getProfileOptions(governorate?: string): Promise<ProfileOptions> {
  const locations = await optionsCache.getOrSet("locations", TTL.options, () =>
    getJson<Record<string, Array<{ delegation: string; localite: string; cp: string }>>>(PATHS.locationsApi),
  );
  const all = locations as Record<string, Array<{ localite: string }>>;
  const governorates = Object.keys(all).sort((left, right) => left.localeCompare(right, "fr"));
  const localities: Record<string, string[]> = {};
  for (const name of governorates) {
    if (governorate && name.toLowerCase() !== governorate.toLowerCase()) continue;
    localities[name] = [...new Set(all[name].map((entry) => entry.localite))].sort((left, right) =>
      left.localeCompare(right, "fr"),
    );
  }
  return {
    governorates: governorate ? governorates.filter((name) => name.toLowerCase() === governorate.toLowerCase()) : governorates,
    localities,
    availability: { ...AVAILABILITY },
    degrees: DEGREES,
  };
}

export async function searchSkills(query: string, limit = 20): Promise<{ total: number; matches: string[] }> {
  const raw = await optionsCache.getOrSet("skills", TTL.options, () =>
    getJson<{ competences?: string[] }>(PATHS.skillsApi),
  );
  const list = (raw as { competences?: string[] }).competences ?? [];
  const needle = query.trim().toLowerCase();
  if (!needle) return { total: list.length, matches: [] };
  const matches = list.filter((skill) => skill.toLowerCase().includes(needle));
  return { total: matches.length, matches: matches.slice(0, Math.max(1, Math.min(limit, 60))) };
}

export async function getSiteInfo(): Promise<{
  site: string;
  name: string;
  logged_in: boolean;
  session_cookie: boolean;
  total_jobs: number;
  internal_jobs_on_page: number;
  applications_total: number | null;
}> {
  const response = await request(PATHS.search);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob returned ${response.status}.`);
  }
  const parsed = parseSearchPage(response.body, response.finalUrl);
  const loggedIn = hasSession() && /D\S*connexion|Mon compte/i.test(response.body);
  let applicationsTotal: number | null = null;
  if (loggedIn) {
    try {
      applicationsTotal = (await listApplications()).total;
    } catch {
      applicationsTotal = null;
    }
  }
  return {
    site: SITE.origin,
    name: SITE.name,
    logged_in: loggedIn,
    session_cookie: hasSession(),
    total_jobs: parsed.total,
    internal_jobs_on_page: parsed.cards.filter((card) => card.internal).length,
    applications_total: applicationsTotal,
  };
}

export async function login(username: string, password: string): Promise<{ ok: true; cookie_file: string }> {
  const page = await csrfFromPage(PATHS.login);
  const response = await request(PATHS.login, {
    method: "POST",
    form: { csrfmiddlewaretoken: page.token, username, password, remember_me: "on" },
  });
  if (response.status !== 200 && response.status !== 302) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob login returned ${response.status}.`);
  }
  const failed = /identifiants? (?:incorrect|invalide)|mot de passe (?:incorrect|invalide)/i.test(response.body);
  if (failed || /\/login\//.test(response.finalUrl)) {
    throw new AppError("SESSION_EXPIRED", "TunisieJob refused the credentials.");
  }
  return { ok: true, cookie_file: saveCookies() };
}

export async function registerAccount(args: {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password: string;
  phone: string;
}): Promise<{ ok: true; redirect: string; cookie_file: string }> {
  const page = await csrfFromPage(PATHS.register);
  const response = await request(PATHS.register, {
    method: "POST",
    form: {
      csrfmiddlewaretoken: page.token,
      first_name: args.firstName,
      last_name: args.lastName,
      email: args.email,
      username: args.username,
      password1: args.password,
      password2: args.password,
      terms: "on",
      phone_country_code: "+216",
      phone: args.phone,
    },
  });
  const errors = [...response.body.matchAll(/<ul class="errorlist[^"]*">([\s\S]*?)<\/ul>/g)]
    .map((match) => match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (errors.length > 0) {
    throw new AppError("FORM_REJECTED", `TunisieJob registration failed: ${errors.join(" | ")}`);
  }
  if (!/\/dashboard/.test(response.finalUrl) && !/D\S*connexion|Mon compte/i.test(response.body)) {
    throw new AppError("FORM_REJECTED", "TunisieJob did not confirm the registration.");
  }
  return { ok: true, redirect: response.finalUrl, cookie_file: saveCookies() };
}

export function jobIdOf(value: string): string {
  return parseJobId(value);
}
