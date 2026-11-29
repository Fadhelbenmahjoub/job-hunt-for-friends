import path from "node:path";
import {
  AppError,
  FORM_SNAPSHOT_SCRIPT,
  appendApplicationRow,
  findReceiptsForJob,
  createBrowserClient,
  hashFile,
  nowIso,
  restoreBrowserSession,
  writeReceipt,
  type FormSnapshot,
  type QuestionAnswer,
} from "job-application-core";
import { BROWSER, COOKIE_FILE, CV_FILE, LIMITS, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import {
  ensureBayt,
  evaluate,
  fill,
  goto,
  pageHtml,
  pageText,
  waitFor,
  wait,
  click,
  tabs,
  select,
} from "./browser.js";
import {
  isExternalApplyUrl,
  planSkillAdds,
  parseApplicationsPage,
  parseApplyForm,
  parseCvForm,
  parseCvPage,
  parseJobPage,
  parseSearchPage,
  type CvSummary,
  type JobCard,
  type JobDetail,
} from "../domain/parse.js";

/** Your Bayt CV id (from the CV page URL). Set BAYT_CV_ID before editing the CV. */
const BAYT_CV_ID = process.env.BAYT_CV_ID ?? "";

function isLoginPage(url: string): boolean {
  return url.includes("/login/");
}

export async function getSiteInfo(): Promise<{ site: string; logged_in: boolean; cv_reference: string | null }> {
  let result = await ensureBayt(PATHS.cv);
  if (isLoginPage(result.url)) {
    // Chrome was restarted and the session cookies are gone: reload the saved jar once.
    const restored = await restoreBrowserSession(createBrowserClient(BROWSER), COOKIE_FILE);
    if (restored > 0) result = await ensureBayt(PATHS.cv);
  }
  const text = await pageText(5000);
  const challenge = /just a moment|verify you are human/i.test(text.title + " " + text.text);
  return {
    site: SITE.origin,
    logged_in: !challenge && !isLoginPage(result.url) && !isLoginPage(text.url),
    cv_reference: /CV\d+/.exec(text.text)?.[0] ?? null,
  };
}

export async function getCv(): Promise<CvSummary> {
  await ensureBayt(PATHS.cv);
  const html = await pageHtml(300_000);
  return parseCvPage(html.html);
}

/**
 * Report the attached CV and compare it with the local PDF. Bayt does not
 * expose a download URL, so identity is proven by the attachment filename plus
 * the SHA-256 of the local file that was uploaded.
 */
export async function getCvAttachment(): Promise<{
  cv_reference: string | null;
  attachment: string | null;
  local_file: string;
  local_sha256: string | null;
  matches_local_filename: boolean;
}> {
  const cv = await getCv();
  const localName = path.basename(CV_FILE);
  return {
    cv_reference: cv.cv_reference,
    attachment: cv.attachment,
    local_file: CV_FILE,
    local_sha256: hashFile(CV_FILE),
    matches_local_filename: Boolean(cv.attachment && localName && cv.attachment.includes(localName.replace(/\.pdf$/i, ""))),
  };
}

/** Turn a user query into Bayt's path segment, e.g. "Node.js" -> "node-js". */
function slugifyJobQuery(query: string): string {
  return query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function searchJobs(
  query: string,
  country?: string,
  limit: number = 20,
  page: number = 1,
): Promise<{
  total: number;
  count: number;
  jobs: JobCard[];
}> {
  // Bayt only applies a keyword through the slug route. A `?q=`/`?keyword=`
  // parameter is silently ignored and returns the whole unfiltered feed,
  // which is why this must stay path-based.
  const slug = slugifyJobQuery(query);
  if (!slug) throw new AppError("INVALID_INPUT", "Search query produces an empty Bayt slug.");
  const prefix = country ? `/en/${country.toLowerCase()}` : "/en";
  const url = new URL(`${prefix}/jobs/${slug}-jobs/`, SITE.origin);
  if (page > 1) url.searchParams.set("page", String(page));
  await ensureBayt(url.pathname + url.search);
  const html = await pageHtml(300_000);
  const parsed = parseSearchPage(html.html, html.url);
  return { total: parsed.total, count: Math.min(limit, parsed.jobs.length), jobs: parsed.jobs.slice(0, limit) };
}

export async function getJob(urlOrId: string | number): Promise<JobDetail> {
  const raw = String(urlOrId);
  const url = /^\d+$/.test(raw) ? `${SITE.origin}/en/job/${raw}/` : raw;
  const parsedUrl = new URL(url);
  await ensureBayt(parsedUrl.pathname + parsedUrl.search);
  const html = await pageHtml(300_000);
  return parseJobPage(html.html, html.url);
}

/**
 * `resolveEmployer: false` classifies the job without following Bayt's hand-off. Following it
 * (`/job/apply/apply/?id=` and "Skip CV download and apply") makes Bayt record an application in the
 * account's list, so a classification-only caller must never do it.
 */
export async function getApplyForm(
  jobId: number,
  options: { resolveEmployer?: boolean } = {},
): Promise<ReturnType<typeof parseApplyForm>> {
  const resolveEmployer = options.resolveEmployer ?? true;
  const url = `${SITE.origin}${PATHS.apply}/${jobId}/?lang=en&jb_id=${jobId}&BtnView=3`;
  const parsedUrl = new URL(url);
  await ensureBayt(parsedUrl.pathname + parsedUrl.search);
  // Employer-collected jobs redirect to /apply/external/<id>/ a moment after load: read the URL after it settles.
  await wait(1200);
  const html = await pageHtml(200_000);
  if (/^https?:/i.test(html.url) && !/bayt\.com/i.test(html.url)) {
    // Signed in, Bayt redirects the apply URL straight to the employer's page: that final URL is the link.
    throw new AppError(
      "EXTERNAL_APPLICATION",
      "This Bayt job is collected by the employer: apply on their site with the hub's external_apply.",
      { employer_url: html.url, bayt_url: `${SITE.origin}/en/job/${jobId}/` },
    );
  }
  if (isExternalApplyUrl(html.url)) {
    const employerUrl = resolveEmployer ? await resolveExternalApply(jobId) : null;
    throw new AppError(
      "EXTERNAL_APPLICATION",
      "This Bayt job is collected by the employer: apply on their site with the hub's external_apply.",
      { employer_url: employerUrl, bayt_url: `${SITE.origin}/en/job/${jobId}/` },
    );
  }
  try {
    return parseApplyForm(html.html, html.url);
  } catch (error) {
    // No form means the job is closed, already applied to, or handed to the
    // employer's site. Say which instead of a generic upstream failure.
    let text = "";
    try {
      text = (await pageText(6_000)).text;
    } catch {
      text = html.html;
    }
    if (/manage application|already applied|you have already applied/i.test(text)) {
      throw new AppError("ALREADY_APPLIED", "Bayt says you already applied to this job.", {
        url: html.url,
      });
    }
    if (/no longer accepting|application closed|job expired|has been filled/i.test(text)) {
      throw new AppError("JOB_CLOSED", "This Bayt job is no longer accepting applications.", { url: html.url });
    }
    throw new AppError(
      "APPLICATION_REJECTED",
      "Bayt shows no Easy Apply form for this job: it is closed, or the employer collects applications elsewhere.",
      { url: html.url, excerpt: text.slice(0, 600), cause: error instanceof Error ? error.message : String(error) },
    );
  }
}

/**
 * Follow Bayt's external hand-off to the employer's own application page and
 * return that URL. Returns null when Bayt itself still answers, so the caller
 * can report the external application without inventing a destination.
 */
export async function resolveExternalApply(jobId: number): Promise<string | null> {
  try {
    const result = await goto(`${SITE.origin}/en/job/apply/apply/?id=${jobId}`);
    const finalUrl = result.url;
    if (!/bayt\.com/i.test(finalUrl) && /^https?:/i.test(finalUrl)) return finalUrl;
    // Recruitment agencies (Michael Page...) sit behind a Bayt interstitial: the employer page only
    // opens, in a new tab, when "Skip CV download and apply" is clicked.
    await goto(`${SITE.origin}/en/job/apply/external/${jobId}/`);
    await click("text=Skip CV download and apply");
    await wait(2500);
    const open = await tabs();
    const external = open.tabs.find((tab) => /^https?:/i.test(tab.url) && !/bayt\.com/i.test(tab.url));
    return external ? external.url : null;
  } catch {
    return null;
  }
}

export interface BaytApplyResult {
  ok: boolean;
  status: "submitted" | "already_applied";
  job: { id: number; title: string; company: string | null; location: string | null; url: string };
  application: { email: string; phone: string; cv_id: string; cv_file: string | null; cv_sha256: string | null };
  verified_in_applications: boolean;
  /** What the Job Questionnaire was filled with, in page order (empty when there was none). */
  questionnaire_answers: Array<{ position: number; question: string; value: string }>;
  receipt?: { json: string; text: string; json_sha256: string; text_sha256: string };
  tracker?: { appended: boolean; path: string; reason?: string };
  message: string;
}

/**
 * Bayt sometimes replaces the simple apply form with a "Job Questionnaire"
 * after the first submit. Fill it from the supplied answers, never guessing:
 * a field is matched to an answer by a fragment of its label, and only when the
 * site gives no usable label (Bayt labels everything "Additional questions")
 * does the answer at the same position apply, in the order the questions are
 * numbered on the page.
 */
async function answerQuestionnaire(answers: QuestionAnswer[]): Promise<{
  filled: number;
  missing: Array<{ question: string; kind: string; options: string[] }>;
  answered: Array<{ position: number; question: string; value: string }>;
}> {
  const snapshot = await evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT);
  if (!/questionnaire/i.test(`${snapshot.title} ${snapshot.body_text}`)) {
    return { filled: 0, missing: [], answered: [] };
  }
  const missing: Array<{ question: string; kind: string; options: string[] }> = [];
  const answered: Array<{ position: number; question: string; value: string }> = [];
  let filled = 0;
  let position = 0;
  const visible = snapshot.fields.filter(
    (field) => field.kind !== "file" && !["hidden", "checkbox"].includes(field.kind),
  );
  for (const field of visible) {
    position += 1;
    // A prefilled field needs no answer: the site already answered it.
    if (String(field.value ?? "").trim() || field.options.some((option) => option.selected)) continue;
    const byFragment = field.question
      ? answers.find((answer) =>
          field.question.toLowerCase().includes(answer.question_contains.toLowerCase()),
        )
      : undefined;
    const match = byFragment ?? answers[position - 1];
    if (!match) {
      missing.push({
        question: field.question || `question ${position} (unlabelled)`,
        kind: field.kind,
        options: field.options.map((option) => option.label),
      });
      continue;
    }
    const value = match.answer.trim();
    if (field.kind === "select") {
      await select(field.selector, value);
    } else if (field.kind === "radio" || field.kind === "checkbox") {
      const option = field.options.find((candidate) =>
        candidate.label.toLowerCase().includes(value.toLowerCase()),
      );
      if (!option) {
        missing.push({ question: field.question, kind: field.kind, options: field.options.map((o) => o.label) });
        continue;
      }
      await click(option.selector);
    } else {
      await fill(field.selector, value);
    }
    filled += 1;
    answered.push({ position, question: field.question || `question ${position} (unlabelled)`, value });
  }
  return { filled, missing, answered };
}

export async function applyJob(args: {
  jobId: number;
  cvId?: string;
  email?: string;
  phone?: string;
  phoneArea?: string;
  answers?: QuestionAnswer[];
}): Promise<BaytApplyResult> {
  const job = await getJob(args.jobId);
  if (job.closed) throw new AppError("JOB_CLOSED", "This Bayt job is closed.");

  const summary = {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    url: job.url,
  };

  const existing = findReceiptsForJob({
    dir: RECEIPT_DIR,
    portal: "bayt",
    jobId: args.jobId,
    jobUrl: job.url,
  });
  if (existing.length > 0) {
    return {
      ok: true,
      status: "already_applied",
      job: summary,
      application: { email: "", phone: "", cv_id: "", cv_file: null, cv_sha256: null },
      verified_in_applications: true,
      questionnaire_answers: [],
      receipt: {
        json: existing[0]._file,
        text: existing[0]._file.replace(/\.json$/i, ".txt"),
        json_sha256: "",
        text_sha256: "",
      },
      message: "A receipt already exists for this Bayt job; nothing was submitted.",
    };
  }

  const form = await getApplyForm(args.jobId);
  // Bayt often leaves the CV select empty ("Select a CV *"), so an empty string
  // must fall through to the primary CV instead of blocking the application.
  const preferredCv = form.cvs.find((cv) => /primary/i.test(cv.label))?.value ?? form.cvs[0]?.value;
  const cvId = args.cvId || form.cv_id || preferredCv;
  if (!cvId) throw new AppError("INVALID_INPUT", "No CV available in the Bayt apply form.");
  if (form.cvs.length > 0 && !form.cvs.some((cv) => cv.value === cvId)) {
    throw new AppError("INVALID_INPUT", `CV ${cvId} is not one of the CVs Bayt offers for this job.`, {
      available: form.cvs,
    });
  }
  const email = (args.email ?? form.email).trim();
  const phone = (args.phone ?? form.phone).trim();
  const area = (args.phoneArea || form.phone_area || "216").replace(/\D/g, "");
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new AppError("INVALID_INPUT", "Bayt apply form has no valid email address.", { email });
  }
  if (!phone) throw new AppError("INVALID_INPUT", "Bayt apply form has no phone number.");

  const applyUrl = `${SITE.origin}${PATHS.apply}/${args.jobId}/?lang=en&jb_id=${args.jobId}&BtnView=3`;
  await switchToApplyFrame();
  // The native select is hidden behind Bayt's searchable dropdown, so a normal
  // Playwright selectOption never becomes visible; set it the way the widget does.
  const cvSet = await evaluate<boolean>(
    `(() => {
      const doc = window.__mcpApplyDocument || document;
      const el = doc.querySelector('#applyToJobForm_cv_id');
      if (!el) return false;
      el.value = ${JSON.stringify(cvId)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value === ${JSON.stringify(cvId)};
    })()`,
  );
  if (!cvSet) throw new AppError("FORM_REJECTED", "Could not select the CV on the Bayt apply form.", { url: applyUrl, cv_id: cvId });
  const emailInput = await evaluate<boolean>(
    `(() => { const el = document.querySelector('#applyToJobForm_emailField, input[name="applyToJobForm[emailField]"], #applyToJobForm_email, input[name="email"]'); return Boolean(el && el.value); })()`,
  );
  if (!emailInput) {
    throw new AppError(
      "FORM_REJECTED",
      "Bayt did not prefill the email field; refusing to submit a form that would create an incomplete application.",
      { apply_url: applyUrl },
    );
  }
  await click('button[name="submit"]');
  await wait(3500);

  // Bayt may now show a Job Questionnaire. Answer it from the supplied answers
  // and submit it before checking for the final confirmation.
  const questionnaire = await answerQuestionnaire(args.answers ?? []);
  if (questionnaire.missing.length > 0) {
    throw new AppError(
      "MISSING_ANSWERS",
      "Bayt accepted the apply form and is showing its Job Questionnaire. " +
        "Required questions have no answer, so the questionnaire was not submitted. " +
        "Re-run with answers in the questionnaire's order; Bayt may already list the application.",
      { questions: questionnaire.missing, answered: questionnaire.answered },
    );
  }
  if (questionnaire.filled > 0) {
    const afterAnswers = await evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT);
    const finalButton = afterAnswers.buttons.find(
      (button) => !button.disabled && /^(submit|submit application|continue|next|envoyer|valider|confirm)$/i.test(button.text.trim()),
    );
    if (!finalButton) {
      throw new AppError("UNSUPPORTED", "Bayt's Job Questionnaire has no submit button.", {
        buttons: afterAnswers.buttons.map((button) => button.text),
      });
    }
    await click(finalButton.selector);
    // Submitting the questionnaire hands off to Bayt's AI interview tool and
    // the application appears in My Jobs a few seconds later. Wait for that.
    await wait(6000);
  }

  const page = await pageText(10_000);
  const text = page.text;
  if (/already applied|you have already applied/i.test(text)) {
    throw new AppError("ALREADY_APPLIED", "Bayt says you have already applied to this job.");
  }
  const successText =
    /application (has been|was) submitted|successfully applied|thank you for applying|your application has been sent|application submitted/i.test(
      text,
    );

  let verified = false;
  if (!successText) {
    for (let attempt = 0; attempt < 3 && !verified; attempt += 1) {
      try {
        verified = await verifyApplication(args.jobId, job.title);
      } catch {
        verified = false;
      }
      if (!verified && attempt < 2) await wait(2500);
    }
  }
  if (!successText && !verified) {
    throw new AppError(
      "FORM_REJECTED",
      `Bayt did not confirm the application (page: ${page.title}).`,
      { url: page.url, excerpt: text.slice(0, 1200) },
    );
  }

  const submittedAt = nowIso();
  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: "bayt",
    site: SITE.origin,
    status: "submitted",
    job: {
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      url: job.url,
    },
    application: {
      status: "submitted",
      submitted_at: submittedAt,
      apply_method: "bayt_easy_apply",
      email,
      phone: `+${area}${phone.replace(/\D/g, "")}`,
      cv_id: cvId,
      cv_file: path.basename(CV_FILE),
      cv_sha256: hashFile(CV_FILE),
      verified_in_applications: verified,
      confirmation_text: successText ? text.slice(0, 1500) : "Verified in Bayt job applications list.",
    },
    extra: { apply_url: applyUrl },
    textLines: [
      `Submitted: ${submittedAt}`,
      `Method: Bayt Easy Apply`,
      `Email: ${email}`,
      `Phone: +${area}${phone.replace(/\D/g, "")}`,
      `CV ID: ${cvId}`,
      `CV file: ${path.basename(CV_FILE)} (sha256 ${hashFile(CV_FILE) ?? "n/a"})`,
      `Verified in applications list: ${verified ? "yes" : "no"}`,
    ],
  });

  const tracker = appendApplicationRow({
    trackerPath: TRACKER_FILE,
    portal: "Bayt",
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
    application: {
      email,
      phone: `+${area}${phone.replace(/\D/g, "")}`,
      cv_id: cvId,
      cv_file: path.basename(CV_FILE),
      cv_sha256: hashFile(CV_FILE),
    },
    verified_in_applications: verified,
    questionnaire_answers: questionnaire.answered,
    receipt,
    tracker,
    message: "Application submitted and receipt written.",
  };
}

/** The Easy Apply form is inside an iframe on some Bayt layouts. */
async function switchToApplyFrame(): Promise<void> {
  const inside = await evaluate<boolean>(`(() => Boolean(document.querySelector('#applyToJobForm_cv_id')))()`);
  if (inside) return;
  const frames = await evaluate<number>(`(() => window.frames.length)()`);
  if (frames === 0) return;
  // The form is same-origin, so this stays inside the page context.
  await evaluate(`(() => {
    for (const frame of Array.from(window.frames)) {
      try {
        if (frame.document && frame.document.querySelector('#applyToJobForm_cv_id')) {
          window.__mcpApplyDocument = frame.document;
          return true;
        }
      } catch {}
    }
    return false;
  })()`);
}

async function verifyApplication(jobId: number, title: string): Promise<boolean> {
  const entries = await listApplications();
  const wanted = String(jobId);
  return entries.some(
    (entry) =>
      entry.url.includes(wanted) ||
      entry.url.includes(`/${wanted}/`) ||
      (title && entry.title.toLowerCase().includes(title.toLowerCase().slice(0, 40))),
  );
}

export async function listApplications(): Promise<
  Array<{ title: string; url: string; company: string | null; date: string | null; status: string | null }>
> {
  await ensureBayt(PATHS.applications);
  const html = await pageHtml(300_000);
  // A logged-out session redirects this page to /login/, which used to parse as
  // an empty list and hide the fact that nothing could be read.
  if (/\/login\//i.test(html.url) || isLoginPage(html.url)) {
    throw new AppError(
      "SESSION_EXPIRED",
      "Bayt is signed out: the applications page redirected to the login page. Sign in in the controlled browser, then retry.",
    );
  }
  return parseApplicationsPage(html.html, html.url);
}

/**
 * Delete one CV entry (education, experience, ...). The page's own deleteItem() sends a GET to
 * B8v.profile.ajaxGetDeleteUrl after a confirm dialog; we send that request directly.
 * Dry run unless confirm is true. Reads the CV page back to prove the entry is gone.
 */
export async function deleteCvItem(
  formName: string,
  itemId: number,
  confirm: boolean,
): Promise<{ ok: boolean; dry_run: boolean; entry: string | null; response?: string }> {
  await ensureBayt(PATHS.cv);
  const findEntry = async (): Promise<string | null> =>
    evaluate<string | null>(`(() => {
      const link = document.querySelector('[data-id="${itemId}"][data-js-aid^="delete"], #edu-del-${itemId}, #exp-del-${itemId}');
      if (!link) return null;
      let node = link;
      for (let i = 0; i < 6 && node.parentElement; i += 1) {
        node = node.parentElement;
        if (node.id && (/-item-/.test(node.id) || /^skill-/.test(node.id))) break;
      }
      return (node.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 300);
    })()`);
  const entry = await findEntry();
  if (!entry) throw new AppError("NOT_FOUND", `No ${formName} entry ${itemId} on the Bayt CV page.`);
  if (!confirm) return { ok: true, dry_run: true, entry };
  const posted = await evaluate<{ status: number; text: string }>(`
    (async () => {
      const p = window.B8v.profile;
      const q = new URLSearchParams({ formName: ${JSON.stringify(formName)}, cv_id: String(p.cvId), itemId: '${itemId}', lang: window.B8.lang, myCv: '1' });
      const sep = p.ajaxGetDeleteUrl.includes('?') ? '&' : '?';
      const res = await fetch(p.ajaxGetDeleteUrl + sep + q.toString(), {
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': window.B8v.csrf.token, Accept: 'application/json, text/javascript, */*' },
      });
      return { status: res.status, text: (await res.text()).slice(0, 200) };
    })()
  `);
  await goto(`${SITE.origin}${PATHS.cv}?t=${Date.now()}`);
  await wait(1500);
  const stillThere = await findEntry();
  return {
    ok: posted.status < 400 && !stillThere,
    dry_run: false,
    entry,
    response: stillThere ? `Bayt answered HTTP ${posted.status} but the entry is still on the CV page.` : "Entry removed.",
  };
}

export interface CvSkill {
  id: number;
  name: string;
}

async function readSkillTags(): Promise<CvSkill[]> {
  const rows = await evaluate<string[]>(
    `(() => [...document.querySelectorAll('#skills .tag')].map((tag) => tag.id.replace('skill-', '') + '\\u0001' + (tag.innerText || '').replace(/\\s+/g, ' ').trim()))()`,
  );
  return rows
    .map((row) => {
      const [id, name] = row.split("\u0001");
      return { id: Number(id), name: name ?? "" };
    })
    .filter((skill) => Number.isFinite(skill.id) && skill.name);
}

/** Skills currently on the CV (name as Bayt shows it, id for delete_cv_item with form_name "skills"). */
export async function listCvSkills(): Promise<CvSkill[]> {
  await ensureBayt(PATHS.cv);
  return readSkillTags();
}

/**
 * Add skills to the CV. The skills modal posts `skillsForm[skillName][]` (a multi-select fed by the site's
 * autocomplete, which accepts any typed text), so several skills go in one request. Dry run unless confirm.
 * Reads the skill tags back: a skill is only reported added when its tag is on the CV page.
 */
export async function addCvSkills(
  skills: string[],
  confirm: boolean,
): Promise<{ ok: boolean; dry_run: boolean; existing: string[]; to_add: string[]; already: string[]; added: string[]; missing: string[]; response?: string }> {
  await ensureBayt(PATHS.cv);
  const existing = (await readSkillTags()).map((skill) => skill.name);
  const { toAdd, already } = planSkillAdds(existing, skills);
  if (!confirm || toAdd.length === 0) {
    return { ok: true, dry_run: !confirm, existing, to_add: toAdd, already, added: [], missing: [] };
  }
  const postSkills = async (names: string[]): Promise<{ status: number; text: string }> => {
    const form = await getCvForm("skills");
    const body = new URLSearchParams();
    for (const field of form.fields.filter((item) => item.type === "hidden" && item.name)) {
      body.append(field.name, String(field.value ?? ""));
    }
    for (const skill of names) body.append("skillsForm[skillName][]", skill);
    body.set("submit", "submit");
    body.set("myCv", "1");
    body.set("modal", "1");
    const saveUrl = `${PATHS.editForm}&_=${Date.now()}&formName=skills&cv_id=${BAYT_CV_ID}&wizardMinified=0&modal=1`;
    return evaluate<{ status: number; text: string }>(`
      (async () => {
        const token = window.B8v?.csrf?.token || '';
        const res = await fetch(${JSON.stringify(saveUrl)}, {
          method: 'POST', credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': token, Accept: 'application/json, text/javascript, */*; q=0.01' },
          body: (() => { const data = new FormData(); for (const [k, v] of new URLSearchParams(${JSON.stringify(body.toString())})) data.append(k, v); return data; })(),
        });
        return { status: res.status, text: (await res.text()).slice(0, 400) };
      })()
    `);
  };
  // Bayt sometimes answers 200 and ignores the post (seen right after deleting tags). The tags are the proof, so
  // read them back on a freshly loaded page and, if some are missing, post those once more.
  let posted = await postSkills(toAdd);
  let stillMissing = toAdd;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await goto(`${SITE.origin}${PATHS.cv}?t=${Date.now()}`);
    await wait(1500);
    const after = (await readSkillTags()).map((skill) => skill.name);
    stillMissing = planSkillAdds(after, toAdd).toAdd;
    if (stillMissing.length === 0 || attempt === 1) break;
    posted = await postSkills(stillMissing);
  }
  const added = toAdd.filter((skill) => !stillMissing.includes(skill));
  return {
    ok: posted.status < 400 && stillMissing.length === 0,
    dry_run: false,
    existing,
    to_add: toAdd,
    already,
    added,
    missing: stillMissing,
    response: stillMissing.length
      ? `Bayt answered HTTP ${posted.status} but these are not on the CV: ${stillMissing.join(", ")}. Bayt said: ${posted.text.slice(0, 300)}`
      : "Skills added.",
  };
}

export async function getCvForm(formName: string, itemId?: number): Promise<{
  action: string;
  method: string;
  csrf: string | null;
  fields: ReturnType<typeof parseCvForm>["fields"];
}> {
  await ensureBayt(PATHS.cv);
  const script = `
    (async () => {
      const token = window.B8v?.csrf?.token || '';
      const params = new URLSearchParams({ formName: ${JSON.stringify(formName)}, cv_id: ${JSON.stringify(BAYT_CV_ID)}, lang: 'en', wizardMinified: '0', modal: '1', myCv: '1' });
      ${itemId ? `params.set('itemId', '${itemId}');` : ""}
      if (token) params.set('YII_CSRF_TOKEN', token);
      const res = await fetch(${JSON.stringify(PATHS.editForm)}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': token },
        body: params
      });
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        return json?.data?.data || json?.data || text;
      } catch {
        return text;
      }
    })()
  `;
  const html = await evaluate<string>(script);
  return parseCvForm(html, `${SITE.origin}${PATHS.cv}`);
}


/** Build the urlencoded body Bayt's own form would send, with the requested changes applied. */
export function buildFormBody(form: { fields: Array<{ name: string; type: string; value: string; checked: boolean; options?: Array<{ value: string; label: string }> }> }, overrides: Record<string, unknown>): string {
  const body = new URLSearchParams();
  const groups = new Map<string, typeof form.fields>();
  for (const field of form.fields) groups.set(field.name, [...(groups.get(field.name) ?? []), field]);
  for (const [name, group] of groups) {
    const has = name in overrides;
    const wanted = overrides[name];
    const toggles = group.some((field) => field.type === "checkbox" || field.type === "radio");
    for (const field of group) {
      if (field.type === "checkbox" || field.type === "radio") {
        let on = field.checked;
        if (has) {
          if (Array.isArray(wanted)) on = wanted.map(String).includes(field.value);
          else if (typeof wanted === "boolean") on = wanted;
          else if (field.type === "checkbox" && (wanted === "0" || wanted === "")) on = false;
          else on = field.value === String(wanted);
        }
        if (on) body.append(name, field.value);
      } else if (field.type === "hidden" && toggles) {
        body.append(name, field.value); // the "unchecked" twin of a checkbox or radio group
      } else if (field.type === "select") {
        // The page sends the visible label (name__v) just before the value of every dropdown.
        const value = has ? String(wanted) : field.value;
        body.append(`${name}__v`, field.options?.find((option) => option.value === value)?.label ?? "");
        body.append(name, value);
      } else {
        body.append(name, has ? String(wanted) : field.value);
      }
    }
  }
  return body.toString();
}

export async function updateCv(formName: string, fields: Record<string, unknown>, itemId?: number): Promise<{
  ok: boolean;
  status: number;
  action: string | null;
  response: string;
}> {
  // Direct API call: read the real form over ajax, merge the changes, POST it back to the same
  // endpoint the page uses. No clicking, so there are no page events to race with.
  const form = await getCvForm(formName, itemId);
  // The page also sends these three markers; without submit=submit the server only re-renders the form.
  // Like the page, say which form and item is being saved in the URL (the form action alone omits it).
  const saveUrl = `${PATHS.editForm}&_=${Date.now()}&formName=${encodeURIComponent(formName)}&cv_id=${BAYT_CV_ID}&wizardMinified=0${itemId ? `&itemId=${itemId}` : ""}&modal=1`;
  const body = `${buildFormBody(form, fields)}&submit=submit&myCv=1&modal=1`;
  const posted = await evaluate<{ status: number; text: string }>(`
    (async () => {
      const token = window.B8v?.csrf?.token || '';
      const res = await fetch(${JSON.stringify(saveUrl)}, {
        method: 'POST', credentials: 'include',
        // multipart, exactly like the page's own save request
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': token, Accept: 'application/json, text/javascript, */*; q=0.01' },
        body: (() => { const data = new FormData(); for (const [k, v] of new URLSearchParams(${JSON.stringify(body)})) data.append(k, v); return data; })(),
      });
      return { status: res.status, text: (await res.text()).slice(0, 1500) };
    })()
  `);
  const result = { ok: posted.status < 400, status: posted.status, action: saveUrl as string | null, response: posted.text };
  await wait(800);
  if (!itemId) {
    // A new entry has no id to read back, so look for its most distinctive text on the CV page.
    const probe = Object.values(fields).filter((value): value is string => typeof value === "string" && /[A-Za-z]{4}/.test(value)).sort((x, y) => x.length - y.length)[0];
    await goto(`${SITE.origin}${PATHS.cv}?t=${Date.now()}`);
    await wait(1500);
    const page = await pageText(60_000);
    const present = Boolean(probe) && page.text.replace(/s+/g, " ").includes(probe.replace(/s+/g, " "));
    return {
      ok: present,
      status: result.status,
      action: result.action,
      response: present
        ? "Entry added and found on the CV page. Do not run this again: it would add a duplicate."
        : `Not found on the CV page after saving. Bayt answered HTTP ${result.status}: ${result.response.slice(0, 400)}. Check get_cv before retrying.`,
    };
  }
  try {
    const saved = await getCvForm(formName, itemId);
    const matches = Object.entries(fields).every(([name, expected]) => {
      const candidates = saved.fields.filter((field) => field.name === name);
      if (candidates.length === 0) return false;
      if (Array.isArray(expected)) {
        const selected = candidates
          .filter((field) => field.checked || field.options?.some((option) => option.selected))
          .map((field) => field.value);
        return expected.map(String).every((value) => selected.includes(value));
      }
      if (typeof expected === "boolean") {
        return candidates.some((field) => field.checked === expected);
      }
      const value = String(expected);
      return candidates.some(
        (field) => field.value === value || field.options?.some((option) => option.selected && option.value === value),
      );
    });
    if (matches) {
      return { ok: true, status: 200, action: result.action, response: "Changes saved successfully" };
    }
  } catch {
    // Fall through to toast detection.
  }
  const page = await pageText(5000);
  const saved = /Changes saved successfully|saved successfully/i.test(page.text);
  return {
    ok: saved,
    status: saved ? 200 : result.status,
    action: result.action,
    response: saved ? "Changes saved successfully" : `Not saved. Bayt answered HTTP ${result.status}: ${result.response.slice(0, 700)}`,
  };
}
