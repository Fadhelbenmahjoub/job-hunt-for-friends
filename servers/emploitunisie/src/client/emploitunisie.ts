import fs from "node:fs";
import path from "node:path";
import {
  AppError,
  FORM_SNAPSHOT_SCRIPT,
  appendApplicationRow,
  findReceiptsForJob,
  hashFile,
  nowIso,
  planFormStep,
  runManualApply,
  sessionRemediation,
  writeReceipt,
  type FormSnapshot,
  type ManualApplyStep,
} from "job-application-core";
import {
  COOKIE_FILE,
  CV_FILE,
  CV_FILE_FR,
  JOB_INDEX,
  LIMITS,
  PATHS,
  PROFILE_FILE,
  RECEIPT_DIR,
  SITE,
  TRACKER_FILE,
} from "../config.js";
import {
  click,
  ensureEmploiTunisie,
  evaluate,
  fill,
  goto,
  pageHtml,
  pageText,
  select,
  setCookies,
  setFiles,
  settle,
  type,
  tabs,
  useTab,
  wait,
} from "./browser.js";
import {
  parseApplyForm,
  parseCompanyPage,
  parseJobPage,
  parseSearchPage,
  jobIdFromUrl,
  type ApplyForm,
  type CompanyPage,
  type JobCard,
  type JobDetail,
} from "../domain/parse.js";

let cookiesLoaded = false;

/** Load the exported cookie jar into the controlled browser once per process. */
async function ensureCookieJar(): Promise<void> {
  if (cookiesLoaded || !fs.existsSync(COOKIE_FILE)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8")) as
      | Array<{ name: string; value: string; domain?: string; path?: string; httpOnly?: boolean; secure?: boolean }>
      | { cookies: Array<{ name: string; value: string; domain?: string; path?: string; httpOnly?: boolean; secure?: boolean }> };
    const jar = Array.isArray(raw) ? raw : raw.cookies;
    if (jar.length > 0) await setCookies(jar);
    cookiesLoaded = true;
  } catch {
    // A malformed jar is not fatal: the browser session may already be signed in.
  }
}

async function open(pathname: string): Promise<{ url: string; title: string }> {
  await ensureCookieJar();
  return ensureEmploiTunisie(pathname);
}

function jobUrl(idOrUrl: string | number): string | null {
  const raw = String(idOrUrl).trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^\/?offre-emploi-tunisie\//i.test(raw)) return `${SITE.origin}/${raw.replace(/^\/+/, "")}`;
  if (/^[a-z0-9-]+-\d+$/i.test(raw)) return `${SITE.origin}${PATHS.job}/${raw}`;
  return null;
}

interface JobIndexEntry {
  url: string;
  title: string;
  seen_at: string;
}

function loadJobIndex(): Record<string, JobIndexEntry> {
  try {
    if (!fs.existsSync(JOB_INDEX)) return {};
    return JSON.parse(fs.readFileSync(JOB_INDEX, "utf8")) as Record<string, JobIndexEntry>;
  } catch {
    return {};
  }
}

function saveJobIndex(index: Record<string, JobIndexEntry>): void {
  try {
    fs.mkdirSync(path.dirname(JOB_INDEX), { recursive: true });
    fs.writeFileSync(JOB_INDEX, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  } catch {
    // The index is a convenience cache; losing it must never fail a tool call.
  }
}

/** Remember every job seen in a listing so numeric ids stay usable. */
function rememberJobs(jobs: Array<{ id: number; url: string; title: string }>): void {
  if (jobs.length === 0) return;
  const index = loadJobIndex();
  const seenAt = nowIso();
  for (const job of jobs) {
    if (!job.id) continue;
    index[String(job.id)] = { url: job.url, title: job.title, seen_at: seenAt };
  }
  saveJobIndex(index);
}

/** Numeric ids have no URL alias; resolve them from the local index built by searches. */
async function resolveJobUrl(idOrUrl: string | number): Promise<string> {
  const direct = jobUrl(idOrUrl);
  if (direct) return direct;
  const raw = String(idOrUrl).trim();
  if (!/^\d+$/.test(raw)) {
    throw new AppError("INVALID_INPUT", "Provide the job URL, its slug-id, or a numeric id seen in a search.", {
      value: raw,
    });
  }
  const cached = loadJobIndex()[raw];
  if (cached?.url) return cached.url;
  throw new AppError(
    "INVALID_INPUT",
    `Job id ${raw} is not in the local index yet. Call search_jobs or find_jobs_to_apply first (it records id → URL), or pass the full job URL.`,
    { value: raw, index_file: JOB_INDEX },
  );
}

export interface SessionInfo {
  site: string;
  logged_in: boolean;
  url: string;
  title: string;
  cookie_file: string;
  cookie_file_present: boolean;
  receipt_dir: string;
  remediation: string;
}

export async function getSessionInfo(): Promise<SessionInfo> {
  await ensureCookieJar();
  const page = await open("/");
  const state = await evaluate<{ login: boolean; account: string | null }>(`(() => {
    const loginLink = document.querySelector('a[href="/login"], a[href*="/login?"]');
    const account = document.querySelector('a[href*="/user/"], a[href*="/mon-compte"], a[href*="/deconnexion"], a[href*="logout"]');
    return { login: Boolean(loginLink), account: account ? (account.innerText || "").trim().slice(0, 60) : null };
  })()`);
  return {
    site: SITE.origin,
    logged_in: !state.login && Boolean(state.account),
    url: page.url,
    title: page.title,
    cookie_file: COOKIE_FILE,
    cookie_file_present: fs.existsSync(COOKIE_FILE),
    receipt_dir: RECEIPT_DIR,
    // Only say how to fix the session when it is broken; a healthy session should not look like an error.
    remediation:
      !state.login && Boolean(state.account) ? "none needed" : sessionRemediation(SITE.name, COOKIE_FILE),
  };
}

export async function searchJobs(
  query: string | undefined,
  page = 0,
  limit: number = LIMITS.defaultPageSize,
): Promise<{ total: number | null; page: number; count: number; jobs: JobCard[] }> {
  // The keyword lives in the path and must be encoded exactly once. Encoding it
  // twice used to be harmless for plain ASCII words, which hid the bug: it only
  // broke accented or multi-word searches, e.g. "développeur" returned 0 offers
  // while "d%C3%A9veloppeur" returns 11 (verified 2026-11-19).
  const path = query
    ? `${PATHS.search}/${encodeURIComponent(query.trim())}`
    : PATHS.search;
  const opened = await open(page > 0 ? `${path}?page=${page}` : path);
  const html = await pageHtml(1_500_000);
  const parsed = parseSearchPage(html.html, html.url || opened.url);
  rememberJobs(parsed.jobs);
  return { total: parsed.total, page: parsed.page, count: Math.min(limit, parsed.jobs.length), jobs: parsed.jobs.slice(0, limit) };
}

export async function getJob(idOrUrl: string | number): Promise<JobDetail> {
  const url = new URL(await resolveJobUrl(idOrUrl));
  const opened = await open(url.pathname + url.search);
  const html = await pageHtml(1_500_000);
  const job = parseJobPage(html.html, html.url || opened.url);
  if (!job.title) {
    throw new AppError("PARSE_FAILED", "Could not read the job page (title missing).", { url: html.url });
  }
  rememberJobs([{ id: job.id, url: job.url, title: job.title }]);
  return job;
}

export async function getCompany(idOrUrl: string | number): Promise<CompanyPage> {
  const raw = String(idOrUrl).trim();
  const url = /^https?:\/\//i.test(raw)
    ? new URL(raw)
    : new URL(`${SITE.origin}${PATHS.company}/${raw.replace(/^\/+/, "")}`);
  const opened = await open(url.pathname + url.search);
  const html = await pageHtml(1_500_000);
  const company = parseCompanyPage(html.html, html.url || opened.url);
  if (!company.name) {
    throw new AppError("NOT_FOUND", "Company page has no name; the recruiter id may be wrong.", { url: html.url });
  }
  return company;
}

export async function getApplyForm(idOrUrl: string | number): Promise<ApplyForm> {
  const job = await getJob(idOrUrl);
  const html = await pageHtml(1_500_000);
  return parseApplyForm(html.html, job.url);
}

export interface AppliedCheck {
  job_id: number;
  applied: boolean;
  message: string | null;
}

/**
 * Ask the site's own endpoint whether this candidate already applied to an
 * offer. Works without loading each job page and is the authoritative guard:
 * the express form silently disables its submit button when the answer is yes.
 */
export async function checkApplied(
  jobIds: Array<number | string>,
  email?: string,
): Promise<AppliedCheck[]> {
  const address = email ?? readProfileFacts()?.email ?? "";
  if (!address) return jobIds.map((id) => ({ job_id: Number(id), applied: false, message: null }));
  const ids = jobIds.map(String);
  const results = await evaluate<Array<{ nid: string; data: string | null }>>(`(async () => {
    const ids = ${JSON.stringify(ids)};
    const email = ${JSON.stringify(address)};
    return Promise.all(ids.map(async (nid) => {
      try {
        const body = new URLSearchParams({ email, nid });
        const response = await fetch("/application/check/mail/", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        const json = await response.json();
        return { nid, data: json && typeof json.data === "string" ? json.data : "" };
      } catch {
        return { nid, data: null };
      }
    }));
  })()`);
  return results.map((entry) => {
    const message = String(entry.data ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      job_id: Number(entry.nid),
      applied: /déjà envoyé une candidature|déjà postulé/i.test(message),
      message: message || null,
    };
  });
}

export interface UnappliedSearch {
  query: string | null;
  total: number | null;
  scanned: number;
  unapplied: JobCard[];
  applied: Array<{ id: number; title: string }>;
}

/** Search offers and drop those the candidate already applied to. */
export async function findJobsToApply(
  query: string | undefined,
  page = 0,
  limit: number = LIMITS.defaultPageSize,
): Promise<UnappliedSearch> {
  const found = await searchJobs(query, page, Math.max(limit * 3, 25));
  const checks = await checkApplied(found.jobs.map((job) => job.id));
  const byId = new Map(checks.map((check) => [check.job_id, check]));
  const unapplied: JobCard[] = [];
  const applied: Array<{ id: number; title: string }> = [];
  for (const job of found.jobs) {
    if (byId.get(job.id)?.applied) applied.push({ id: job.id, title: job.title });
    else unapplied.push(job);
  }
  return {
    query: query ?? null,
    total: found.total,
    scanned: found.jobs.length,
    unapplied: unapplied.slice(0, limit),
    applied,
  };
}

export interface ProfileFacts {
  civility: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  city: string;
  birth_date: string;
}

/** Read the quick-fill table from the private applicant profile. */
export function readProfileFacts(file = PROFILE_FILE): ProfileFacts | null {
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8");
  const row = (label: RegExp): string => {
    const match = new RegExp(`\\|\\s*${label.source}[^|]*\\|\\s*([^|]+)\\|`, "i").exec(text);
    return match ? match[1].replace(/\s+/g, " ").trim() : "";
  };
  const first = row(/Given name \/ Prénom[^|]*/);
  const last = row(/Family name \/ Nom[^|]*/);
  const email = row(/Email/);
  const phone = row(/Mobile/);
  const sex = row(/Sex/);
  const city = row(/Current address/);
  const birth = row(/Date of birth/);
  const titleCase = (value: string) =>
    value
      .toLowerCase()
      .split(/\s+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  return {
    civility: /\bm\b|male|ذكر/i.test(sex) ? "Mr" : "Mme",
    first_name: titleCase(first.split("/")[0].trim()),
    last_name: titleCase(last.split("/")[0].trim()),
    email: email.split(/\s+/)[0],
    phone: (phone.match(/\d{8}/) ?? [""])[0],
    city: /sousse/i.test(city) ? "Sousse" : city.split(",")[0],
    birth_date: (birth.match(/\d{2}\/\d{2}\/\d{4}/) ?? [""])[0],
  };
}

/** Default answers keyed by the visible French labels of the express form. */
export function defaultAnswers(job?: Pick<JobDetail, "title" | "company">): Array<{ question_contains: string; answer: string }> {
  const facts = readProfileFacts();
  const answers: Array<{ question_contains: string; answer: string }> = [];
  if (facts) {
    if (facts.civility) answers.push({ question_contains: "civilité", answer: facts.civility });
    if (facts.first_name) answers.push({ question_contains: "prénom", answer: facts.first_name });
    if (facts.last_name) answers.push({ question_contains: "nom", answer: facts.last_name });
    if (facts.email) answers.push({ question_contains: "email", answer: facts.email });
    if (facts.phone) answers.push({ question_contains: "tel", answer: facts.phone });
    if (facts.birth_date) answers.push({ question_contains: "naissance", answer: facts.birth_date });
    if (facts.city) answers.push({ question_contains: "ville", answer: facts.city });
  }
  // Step 2 of the express form: fixed profile facts, not free text.
  answers.push({ question_contains: "métier", answer: "Informatique, nouvelles technologies" });
  answers.push({ question_contains: "niveau d", answer: "Bac+5 et plus" });
  answers.push({ question_contains: "expérience global", answer: "Débutant < 2 ans" });
  answers.push({
    question_contains: "reconnais avoir lu",
    answer: "oui",
  });
  if (job) {
    answers.push({
      question_contains: "body",
      answer: [
        `Madame, Monsieur,`,
        ``,
        `Je vous adresse ma candidature pour le poste de ${job.title}${job.company ? ` chez ${job.company}` : ""}.`,
        `Ingénieur en génie informatique (diplômé EPI Sousse, 2025) et développeur full-stack, je conçois des applications web de bout en bout : interfaces React/TypeScript, API Node.js, bases de données SQL et déploiement.`,
        `Mon expérience couvre également l'intégration de services, la qualité logicielle et le travail en équipe agile.`,
        `Je reste disponible pour un entretien et vous remercie de l'attention portée à ma candidature.`,
        ``,
        `Cordialement,`,
        facts ? `${facts.first_name} ${facts.last_name}` : "",
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    });
  }
  return answers;
}

async function uploadResume(driver: { upload: (selector: string, files: string[]) => Promise<unknown>; wait: (ms: number) => Promise<unknown> }): Promise<void> {
  const hasFileInput = await evaluate<boolean>(
    `(() => Boolean(document.querySelector('#emacandidature-express-application-multistep input[type="file"]')))`,
  );
  if (!hasFileInput) return;

  const currentFid = () =>
    evaluate<string | null>(`(() => document.querySelector('input[name*="[fid]"]')?.value ?? null)()`);
  const fid = await currentFid();
  if (fid && fid !== "0") return;

  const file = fs.existsSync(CV_FILE) ? CV_FILE : CV_FILE_FR;
  if (!fs.existsSync(file)) {
    throw new AppError("INVALID_INPUT", `CV file not found: ${CV_FILE}`);
  }
  await driver.upload('#emacandidature-express-application-multistep input[type="file"]', [file]);
  await driver.wait(600);

  // Drupal's managed-file widget hides its "Visualiser" submit, so Playwright
  // will not click it; dispatch the events directly. This only uploads the file
  // (verified: it does not create the application) and fills the hidden fid.
  const triggered = await evaluate<boolean>(`(() => {
    const button = document.querySelector('input[name$="_upload_button"]');
    if (!button) return false;
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    button.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    button.click();
    return true;
  })()`);
  if (!triggered) {
    throw new AppError("FORM_REJECTED", "The CV upload control is missing from the form.", { file });
  }

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const value = await currentFid();
    if (value && value !== "0") return;
    await driver.wait(1000);
  }
  throw new AppError("FORM_REJECTED", "The CV upload did not complete; refusing to submit without an attached CV.", {
    file,
  });
}

export interface ApplyResult {
  ok: boolean;
  status: "submitted" | "dry_run" | "needs_answers" | "already_applied" | "closed";
  job: { id: number; title: string; company: string | null; location: string | null; url: string };
  steps: ManualApplyStep[];
  missing?: Array<{ question: string; kind: string; options: string[] }>;
  preview?: { url: string; title: string; heading: string | null; fields: number; required: number; buttons: string[]; captcha: boolean };
  confirmation_text?: string;
  final_url?: string;
  receipt?: { json: string; text: string; json_sha256: string; text_sha256: string };
  tracker?: { appended: boolean; path: string; reason?: string };
  message: string;
}

function previewOf(snapshot: FormSnapshot) {
  return {
    url: snapshot.url,
    title: snapshot.title,
    heading: snapshot.heading,
    fields: snapshot.fields.length,
    required: snapshot.fields.filter((field) => field.required).length,
    buttons: snapshot.buttons.map((button) => button.text),
    captcha: snapshot.captcha,
  };
}

function driver() {
  return {
    goto: async (url: string) => goto(url),
    snapshot: async () => evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT),
    fill: async (selector: string, value: string) => {
      // Masked and intl-tel inputs reject direct value assignment, so clear
      // the field and type the value with real keystrokes.
      await evaluate(
        `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`,
      );
      await type(selector, value);
    },
    select: async (selector: string, option: { value?: string; label?: string }) =>
      select(selector, option.value ?? option.label ?? ""),
    click: async (selector: string) => {
      const before = await tabs();
      await click(selector);
      await wait(600);
      const after = await tabs();
      if (after.tabs.length > before.tabs.length) {
        await useTab(after.tabs.length - 1);
        await settle();
      }
    },
    upload: async (selector: string, files: string[]) => setFiles(selector, files),
    wait: async (ms: number) => wait(ms),
    settle: async () => settle(),
  };
}

export interface PreviewResult {
  ok: boolean;
  status: "preview" | "needs_answers" | "already_applied" | "closed";
  job: { id: number; title: string; company: string | null; location: string | null; url: string };
  url: string;
  title: string;
  heading: string | null;
  filled: number;
  selected: number;
  clicked: number;
  skipped: number;
  resume_attached: boolean;
  fields: Array<{ label: string; kind: string; required: boolean }>;
  missing: Array<{ question: string; kind: string; options: string[] }>;
  buttons: string[];
  message: string;
}

/**
 * Fill the express form and stop. The portal creates the application on the
 * first "Suivant" POST, so a preview must never click a forward button: it
 * fills the visible step, attaches the CV and reports what would be sent.
 */
export async function previewApplication(args: {
  job: string | number;
  answers?: Array<{ question_contains: string; answer: string }>;
  resumePath?: string;
}): Promise<PreviewResult> {
  const job = await getJob(args.job);
  const summary = { id: job.id, title: job.title, company: job.company, location: job.location, url: job.url };
  const empty = { filled: 0, selected: 0, clicked: 0, skipped: 0, resume_attached: false, fields: [], missing: [], buttons: [] };

  if (job.closed) {
    return { ok: true, status: "closed", job: summary, url: job.url, title: job.title, heading: null, ...empty, message: "This offer is closed." };
  }
  const existing = findReceiptsForJob({ dir: RECEIPT_DIR, portal: "emploitunisie", jobId: job.id, jobUrl: job.url });
  const [precheck] = await checkApplied([job.id]);
  if (existing.length > 0 || precheck?.applied) {
    return {
      ok: true,
      status: "already_applied",
      job: summary,
      url: job.url,
      title: job.title,
      heading: null,
      ...empty,
      message: precheck?.message ?? "A receipt already exists for this job.",
    };
  }

  const answers = [...(args.answers ?? []), ...defaultAnswers(job)];
  const resumePath = args.resumePath ?? (fs.existsSync(CV_FILE) ? CV_FILE : CV_FILE_FR);
  const opened = await open(new URL(job.apply_url).pathname + new URL(job.apply_url).hash);
  await settle();
  await wait(800);

  try {
    await uploadResume({ upload: async (selector, files) => setFiles(selector, files), wait: async (ms) => wait(ms) });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("FORM_REJECTED", "The CV could not be attached during preview.", { file: resumePath });
  }

  let snapshot = await evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT);
  const plan = planFormStep(snapshot, answers, { resumePath });
  let filled = 0;
  let selected = 0;
  let clicked = 0;
  let skipped = 0;
  for (const action of plan.actions) {
    if (action.action === "skip" || action.action === "needs_answer") {
      skipped += 1;
      continue;
    }
    if (action.action === "fill") {
      if (!action.value) {
        skipped += 1;
        continue;
      }
      if (action.field.kind === "file") {
        await setFiles(action.field.selector, [action.value]);
      } else {
        await fill(action.field.selector, action.value);
      }
      filled += 1;
      continue;
    }
    if (action.action === "select") {
      const option = action.option ?? { value: action.value ?? "", label: action.value ?? "" };
      await select(action.field.selector, option.value || option.label);
      selected += 1;
      continue;
    }
    if (action.action === "click" && action.option) {
      await click(action.option.selector);
      clicked += 1;
    }
  }
  await wait(700);
  snapshot = await evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT);

  const resumeAttached = await evaluate<boolean>(
    `(() => {
      const el = document.querySelector('#emacandidature-express-application-multistep input[type="file"]');
      return Boolean(el && el.files && el.files.length > 0);
    })()`,
  );

  return {
    ok: plan.missing.length === 0,
    status: plan.missing.length === 0 ? "preview" : "needs_answers",
    job: summary,
    url: opened.url,
    title: snapshot.title,
    heading: snapshot.heading,
    filled,
    selected,
    clicked,
    skipped,
    resume_attached: resumeAttached,
    fields: snapshot.fields.map((field) => ({
      label: field.question || field.name || "",
      kind: field.kind,
      required: field.required,
    })),
    missing: plan.missing,
    buttons: snapshot.buttons.map((button) => button.text),
    message:
      plan.missing.length === 0
        ? "Step filled and CV attached; nothing was submitted. The offer only receives the application when a forward button is clicked."
        : "Some required questions still need answers; nothing was submitted.",
  };
}

/**
 *
 * `dryRun` (default) fills everything and stops at the last step; only an
 * explicit `confirm` submits. Required unanswered questions abort with
 * MISSING_ANSWERS instead of guessing.
 */
export async function applyJob(args: {
  job: string | number;
  answers?: Array<{ question_contains: string; answer: string }>;
  resumePath?: string;
  dryRun?: boolean;
  maxSteps?: number;
}): Promise<ApplyResult | PreviewResult> {
  if (args.dryRun ?? true) {
    // The portal records the application on the first "Suivant" POST, so a dry
    // run is a fill-only preview that never clicks forward.
    return previewApplication({ job: args.job, answers: args.answers, resumePath: args.resumePath });
  }
  const job = await getJob(args.job);
  const summary = { id: job.id, title: job.title, company: job.company, location: job.location, url: job.url };

  if (job.closed) {
    return { ok: true, status: "closed", job: summary, steps: [], message: "This offer is closed." };
  }

  const existing = findReceiptsForJob({ dir: RECEIPT_DIR, portal: "emploitunisie", jobId: job.id, jobUrl: job.url });
  if (existing.length > 0) {
    return {
      ok: true,
      status: "already_applied",
      job: summary,
      steps: [],
      receipt: {
        json: existing[0]._file,
        text: existing[0]._file.replace(/\.json$/i, ".txt"),
        json_sha256: "",
        text_sha256: "",
      },
      message: "A receipt already exists for this job; nothing was submitted.",
    };
  }

  const form = await getApplyForm(args.job);
  if (form.already_applied) {
    return {
      ok: true,
      status: "already_applied",
      job: summary,
      steps: [],
      message: "The form says this account has already applied.",
    };
  }

  // The site disables its own submit button when the candidate already applied,
  // so ask the same endpoint up front instead of stalling in the form.
  const [precheck] = await checkApplied([job.id]);
  if (precheck?.applied) {
    return {
      ok: true,
      status: "already_applied",
      job: summary,
      steps: [],
      message: precheck.message ?? "This account already applied to this offer.",
    };
  }

  const answers = [...(args.answers ?? []), ...defaultAnswers(job)];
  const resumePath = args.resumePath ?? (fs.existsSync(CV_FILE) ? CV_FILE : CV_FILE_FR);

  const result = await runManualApply(driver(), {
    url: job.apply_url,
    answers,
    resumePath,
    dryRun: false,
    maxSteps: args.maxSteps ?? 10,
    portal: SITE.name,
    submitLabel: "postuler|candidater|envoyer",
    prepare: uploadResume,
  });

  if (result.status === "needs_answers") {
    return {
      ok: false,
      status: "needs_answers",
      job: summary,
      steps: result.steps,
      missing: result.missing,
      preview: result.preview ? previewOf(result.preview) : undefined,
      final_url: result.final_url,
      message: "Required questions still need answers. Re-run with answers; nothing was submitted.",
    };
  }
  if (result.status === "closed") {
    return { ok: true, status: "closed", job: summary, steps: result.steps, message: "The form says the offer is closed." };
  }
  if (result.status === "already_applied") {
    return { ok: true, status: "already_applied", job: summary, steps: result.steps, message: "Already applied." };
  }
  if (result.status === "dry_run") {
    return {
      ok: true,
      status: "dry_run",
      job: summary,
      steps: result.steps,
      preview: result.preview ? previewOf(result.preview) : undefined,
      final_url: result.final_url,
      message: "Form filled and stopped before submission. Re-run with dry_run=false to submit.",
    };
  }

  const submittedAt = nowIso();
  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: "emploitunisie",
    site: SITE.origin,
    status: "submitted",
    job: summary,
    application: {
      status: "submitted",
      submitted_at: submittedAt,
      apply_method: "express_form",
      resume: path.basename(resumePath),
      resume_sha256: hashFile(resumePath),
      answers_used: answers.map((answer) => answer.question_contains),
      confirmation_text: result.confirmation_text?.slice(0, 1500) ?? null,
    },
    textLines: [
      `Submitted: ${submittedAt}`,
      "Method: express application form (Emploi Tunisie)",
      `Job: ${job.title}${job.company ? ` at ${job.company}` : ""}`,
      `Resume: ${path.basename(resumePath)} (sha256 ${hashFile(resumePath) ?? "n/a"})`,
    ],
  });

  const tracker = appendApplicationRow({
    trackerPath: TRACKER_FILE,
    portal: "Emploi Tunisie",
    company: job.company ?? "",
    title: job.title,
    jobId: job.id,
    status: "submitted",
    receiptPath: receipt.json,
    appliedAt: submittedAt,
    url: job.url,
  });

  return {
    ok: true,
    status: "submitted",
    job: summary,
    steps: result.steps,
    confirmation_text: result.confirmation_text?.slice(0, 1000),
    final_url: result.final_url,
    receipt,
    tracker,
    message: "Application submitted and receipt written.",
  };
}

export interface ApplicationEntry {
  title: string;
  url: string | null;
  company: string | null;
  status: string | null;
  date: string | null;
}

/**
 * Applications list. The page is behind login; when the session is anonymous
 * the caller gets a typed SESSION_EXPIRED with the exact remediation step.
 */
export async function listApplications(): Promise<ApplicationEntry[]> {
  await ensureCookieJar();
  const page = await goto(`${SITE.origin}/user`);
  await settle();
  await wait(800);
  if (/\/login/.test(page.url)) {
    throw new AppError("SESSION_EXPIRED", sessionRemediation(SITE.name, COOKIE_FILE), { url: page.url });
  }
  const text = await pageText(20_000);
  const html = await pageHtml(1_500_000);
  const entries: ApplicationEntry[] = [];
  const seen = new Set<string>();
  for (const match of html.html.matchAll(/<a[^>]+href="([^"]*offre-emploi-tunisie[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = match[1];
    const title = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!title || title.length > 160 || seen.has(href)) continue;
    seen.add(href);
    entries.push({
      title,
      url: href.startsWith("http") ? href : `${SITE.origin}${href}`,
      company: null,
      status: /postul/i.test(text.text) ? "applied" : null,
      date: null,
    });
  }
  return entries;
}
