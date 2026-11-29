import path from "node:path";
import {
  AppError,
  appendApplicationRow,
  findReceiptsForJob,
  hashFile,
  nowIso,
  sessionRemediation,
  writeReceipt,
} from "job-application-core";
import { CV_FILE, LIMITS, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import {
  classifyApplyStep,
  forwardButton,
  matchOption,
  planStep,
  type ApplyAnswer,
  type ApplyButton,
  type ApplySnapshot,
  type FieldAction,
  type MissingAnswer,
  type StepPlan,
} from "../domain/apply.js";
import {
  click,
  ensureIndeed,
  evaluate,
  fill,
  goto,
  selectOption,
  setFiles,
  settle,
  wait,
} from "./browser.js";
import { getJob, readApplyTarget, verifyAppliedOnMyJobs } from "./indeed.js";
import type { JobDetail } from "../domain/parse.js";

/**
 * Runs in the page. Tags every interactive element with a `data-mcp-target`
 * attribute so the Node side can act on a stable selector after the snapshot,
 * and returns a fully serializable description of the step.
 */
const SNAPSHOT_SCRIPT = `(() => {
  const clean = (value) => String(value == null ? '' : value).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
  const textOf = (el) => clean(el && (el.innerText || el.textContent));
  const isVisible = (el) => {
    if (!el) return false;
    if (String(el.getAttribute('type') || '').toLowerCase() === 'hidden') return false;
    if (el.getClientRects().length === 0) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };
  const labelText = (el) => {
    const ids = String(el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean);
    if (ids.length) {
      const joined = clean(ids.map((id) => textOf(document.getElementById(id))).join(' '));
      if (joined) return joined;
    }
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    if (el.id) {
      const label = document.querySelector('label[for="' + el.id.replace(/["\\\\]/g, '\\\\$&') + '"]');
      if (label && textOf(label)) return textOf(label);
    }
    const wrapping = el.closest('label');
    if (wrapping && textOf(wrapping)) return textOf(wrapping);
    return '';
  };
  const questionFor = (el) => {
    const direct = clean(labelText(el).replace(/\\*\\s*$/, ''));
    if (direct && direct.length < 400) return direct;
    let node = el.parentElement;
    for (let depth = 0; depth < 5 && node; depth += 1) {
      const heading = node.querySelector('legend, h2, h3, h4');
      const text = clean(textOf(heading).replace(/\\*\\s*$/, ''));
      if (text && text.length < 400) return text;
      node = node.parentElement;
    }
    return direct;
  };
  const groupQuestion = (group) => {
    const first = group[0];
    const fieldset = first.closest('fieldset');
    if (fieldset) {
      const legend = clean(textOf(fieldset.querySelector('legend')).replace(/\\*\\s*$/, ''));
      if (legend) return legend;
    }
    const role = first.closest('[role="radiogroup"], [role="group"]');
    if (role) {
      const ids = String(role.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean);
      const joined = clean(ids.map((id) => textOf(document.getElementById(id))).join(' '));
      if (joined) return joined;
      const aria = clean(role.getAttribute('aria-label'));
      if (aria) return aria;
    }
    let node = first.parentElement;
    for (let depth = 0; depth < 6 && node; depth += 1) {
      const heading = node.querySelector('h1, h2, h3, h4, legend');
      const text = clean(textOf(heading).replace(/\\*\\s*$/, ''));
      if (text && text.length < 300 && !/^(yes|no|oui|non)$/i.test(text)) return text;
      node = node.parentElement;
    }
    return questionFor(first);
  };
  const optionLabel = (el) => {
    if (el.id) {
      const label = document.querySelector('label[for="' + el.id.replace(/["\\\\]/g, '\\\\$&') + '"]');
      if (label && textOf(label)) return textOf(label);
    }
    const wrapping = el.closest('label');
    if (wrapping && textOf(wrapping)) return textOf(wrapping);
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    return clean(el.value);
  };

  let counter = 0;
  const tag = (el) => {
    const id = 'mcp' + counter;
    counter += 1;
    el.setAttribute('data-mcp-target', id);
    return id;
  };
  const selectorFor = (el) => '[data-mcp-target="' + tag(el) + '"]';

  const elements = Array.from(document.querySelectorAll('input, textarea, select'));
  const fields = [];
  const seenGroups = new Set();
  const typeOf = (el) => el.tagName.toLowerCase() === 'input'
    ? String(el.getAttribute('type') || 'text').toLowerCase()
    : el.tagName.toLowerCase();

  for (const el of elements) {
    const type = typeOf(el);
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
    if (!isVisible(el)) continue;
    if (/recaptcha|g-recaptcha/i.test(String(el.name || '') + ' ' + String(el.id || ''))) continue;
    if (el.closest('.g-recaptcha, [data-sitekey]')) continue;

    if (type === 'radio' || type === 'checkbox') {
      const groupKey = type + '::' + (el.name || el.id);
      if (seenGroups.has(groupKey)) continue;
      seenGroups.add(groupKey);
      const group = elements.filter((other) => {
        const otherType = typeOf(other);
        if (otherType !== type) return false;
        if ((other.name || other.id) !== (el.name || el.id)) return false;
        return isVisible(other);
      });
      const options = group.map((option) => ({
        label: optionLabel(option),
        value: String(option.value || ''),
        selected: !!option.checked,
        selector: selectorFor(option)
      }));
      const question = groupQuestion(group);
      const required = group.some(
        (option) => option.required || option.getAttribute('aria-required') === 'true'
      ) || /\\*\\s*$/.test(question);
      fields.push({
        index: fields.length,
        kind: type,
        selector: options[0].selector,
        name: el.name || null,
        id: el.id || null,
        question: clean(question.replace(/\\*\\s*$/, '')),
        required,
        value: null,
        options
      });
      continue;
    }

    const selector = selectorFor(el);
    const rawQuestion = questionFor(el);
    const required = !!el.required || el.getAttribute('aria-required') === 'true' || /\\*\\s*$/.test(rawQuestion);
    const kind = type === 'file' ? 'file' : type === 'select' ? 'select' : el.tagName.toLowerCase() === 'textarea' ? 'textarea' : 'text';
    const options = type === 'select'
      ? Array.from(el.options).map((option) => ({
          label: clean(option.text),
          value: String(option.value),
          selected: option.selected,
          selector: ''
        }))
      : [];
    fields.push({
      index: fields.length,
      kind,
      selector,
      name: el.name || null,
      id: el.id || null,
      question: clean(rawQuestion.replace(/\\*\\s*$/, '')),
      required,
      value: kind === 'file' ? null : String(el.value || ''),
      options
    });
  }

  const buttons = [];
  document.querySelectorAll('button, a[role="button"], input[type="submit"]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = textOf(el) || clean(el.value);
    if (!text || text.length > 80) return;
    buttons.push({
      text,
      selector: selectorFor(el),
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true'
    });
  });

  const errors = [];
  document.querySelectorAll('[role="alert"], [aria-live="assertive"], [class*="error" i], [data-testid*="error" i]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = textOf(el);
    if (text && text.length < 300 && !errors.includes(text)) errors.push(text);
  });

  const body = document.body ? String(document.body.innerText || '') : '';
  return {
    url: location.href,
    title: document.title,
    step: 'unknown',
    progress: (body.match(/\\b\\d{1,3}%/) || [null])[0],
    heading: clean(textOf(document.querySelector('h1'))) || null,
    body_text: body.slice(0, 8000),
    fields,
    buttons,
    errors,
    captcha: !!document.querySelector('iframe[src*="recaptcha"], .g-recaptcha, [data-sitekey]')
  };
})()`;

export interface ApplyStepRecord {
  url: string;
  step: string;
  filled: number;
  clicked: number;
  uploaded: number;
  skipped: number;
  errors: string[];
}

export interface ApplyJobOptions {
  key: string;
  answers?: ApplyAnswer[];
  resume_path?: string;
  dry_run?: boolean;
  max_steps?: number;
}

export interface ApplyJobResult {
  ok: boolean;
  status: "submitted" | "dry_run" | "needs_answers" | "already_applied" | "external" | "closed";
  job: Pick<JobDetail, "key" | "title" | "company" | "location" | "url">;
  steps: ApplyStepRecord[];
  missing?: MissingAnswer[];
  preview?: ApplySnapshot;
  receipt?: { json: string; text: string; json_sha256: string; text_sha256: string };
  tracker?: { appended: boolean; path: string; reason?: string };
  message?: string;
}

export async function readApplySnapshot(): Promise<ApplySnapshot> {
  const snapshot = await evaluate<ApplySnapshot>(SNAPSHOT_SCRIPT);
  return { ...snapshot, step: classifyApplyStep(snapshot.url, snapshot.body_text ?? "") };
}

async function executePlan(plan: StepPlan): Promise<Omit<ApplyStepRecord, "url" | "step" | "errors">> {
  const counts = { filled: 0, clicked: 0, uploaded: 0, skipped: 0 };
  for (const action of plan.actions) {
    if (action.action === "skip" || action.action === "needs_answer") {
      counts.skipped += 1;
      continue;
    }
    if (action.action === "fill") {
      if (!action.value) {
        counts.skipped += 1;
        continue;
      }
      if (action.field.kind === "file") {
        await setFiles(action.field.selector, [action.value]);
        counts.uploaded += 1;
        continue;
      }
      await fill(action.field.selector, action.value);
      counts.filled += 1;
      continue;
    }
    if (action.action === "select") {
      const option = action.option ?? matchOption(action.value ?? "", action.field.options);
      if (!option) {
        counts.skipped += 1;
        continue;
      }
      await selectOption(action.field.selector, option.value ? { value: option.value } : { label: option.label });
      counts.clicked += 1;
      continue;
    }
    if (action.action === "click") {
      const target = action.option ?? matchOption(action.value ?? "", action.field.options);
      if (!target) {
        counts.skipped += 1;
        continue;
      }
      await click(target.selector);
      counts.clicked += 1;
    }
  }
  return counts;
}

async function clickForward(): Promise<{ clicked: string; snapshot: ApplySnapshot } | null> {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const snapshot = await readApplySnapshot();
    const button = forwardButton(snapshot.buttons);
    if (button) {
      await click(button.selector);
      await wait(1500);
      return { clicked: button.text, snapshot };
    }
    await wait(800);
  }
  return null;
}

/**
 * Smart-apply renders client-side and transitions can take several seconds.
 * Poll until the funnel reports a new step instead of trusting the first read.
 */
async function waitForStepChange(previous: ApplySnapshot, timeoutMs = 20_000): Promise<ApplySnapshot> {
  const deadline = Date.now() + timeoutMs;
  let snapshot = await readApplySnapshot();
  while (Date.now() < deadline) {
    if (snapshot.url !== previous.url) return snapshot;
    if (snapshot.step !== previous.step && snapshot.step !== "unknown") return snapshot;
    if (snapshot.step === "review" || snapshot.step === "submitted" || snapshot.step === "already_applied") {
      return snapshot;
    }
    await wait(900);
    snapshot = await readApplySnapshot();
  }
  return snapshot;
}

/** Poll until the form has rendered fields or an actionable button. */
async function waitForApplyReady(timeoutMs = 20_000): Promise<ApplySnapshot> {
  const deadline = Date.now() + timeoutMs;
  let snapshot = await readApplySnapshot();
  while (Date.now() < deadline) {
    const ready =
      snapshot.fields.length > 0 ||
      snapshot.buttons.some((button) => /continue|next|review|submit/i.test(button.text));
    if (ready) return snapshot;
    await wait(900);
    snapshot = await readApplySnapshot();
  }
  return snapshot;
}

async function waitForSubmitButton(timeoutMs = 20_000): Promise<ApplyButton | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const snapshot = await readApplySnapshot();
    const button = snapshot.buttons.find(
      (candidate) => !candidate.disabled && /^submit(?: your)? application$/i.test(candidate.text.trim()),
    );
    if (button) return button;
    await wait(1000);
  }
  return null;
}

async function waitForSubmitted(timeoutMs = 25_000): Promise<ApplySnapshot> {
  const deadline = Date.now() + timeoutMs;
  let snapshot = await readApplySnapshot();
  while (Date.now() < deadline) {
    if (snapshot.step === "submitted" || snapshot.step === "already_applied") return snapshot;
    await wait(1500);
    snapshot = await readApplySnapshot();
  }
  return snapshot;
}

function jobSummary(job: JobDetail): ApplyJobResult["job"] {
  return {
    key: job.key,
    title: job.title,
    company: job.company,
    location: job.location,
    url: job.url,
  };
}

/**
 * Drive Indeed's smart-apply funnel. Every step is snapshotted before it is
 * touched; required questions without a configured answer abort the run with
 * `MISSING_ANSWERS` instead of guessing.
 */
export async function applyToJob(options: ApplyJobOptions): Promise<ApplyJobResult> {
  const key = options.key;
  const resumePath = options.resume_path || CV_FILE;
  const answers = options.answers ?? [];
  const maxSteps = Math.min(Math.max(1, options.max_steps ?? LIMITS.maxApplySteps), 20);
  const job = await getJob(key);
  const steps: ApplyStepRecord[] = [];

  const existing = findReceiptsForJob({ dir: RECEIPT_DIR, portal: "indeed", jobKey: key });
  if (existing.length > 0) {
    return {
      ok: true,
      status: "already_applied",
      job: jobSummary(job),
      steps,
      receipt: {
        json: existing[0]._file,
        text: existing[0]._file.replace(/\.json$/i, ".txt"),
        json_sha256: "",
        text_sha256: "",
      },
      message: "A receipt already exists for this job; nothing was submitted.",
    };
  }

  const target = await readApplyTarget(key);

  if (target.applied) {
    return {
      ok: true,
      status: "already_applied",
      job: jobSummary(job),
      steps,
      message: "Indeed reports this job as already applied; nothing was submitted.",
    };
  }

  if (!target.apply_url) {
    return {
      ok: false,
      status: "external",
      job: jobSummary(job),
      steps,
      message: target.external
        ? "This employer only accepts applications on its own site. Use the job URL and the controlled browser."
        : "Indeed exposes no Apply button for this job (it may be closed, expired or region-restricted).",
    };
  }

  await goto(target.apply_url);
  await settle();
  await wait(1200);

  // Indeed blocks smart apply until onboarding is finished; say so before any
  // form work instead of failing halfway through.
  const opening = await readApplySnapshot();
  if (/\/onboarding\b/i.test(opening.url)) {
    throw new AppError(
      "NEEDS_ONBOARDING",
      "Indeed is showing its onboarding flow, so smart apply cannot start. Ask the human to finish onboarding in the controlled browser (pay preference included), then retry.",
      { url: opening.url, step: "onboarding" },
    );
  }

  let submitted: ApplySnapshot | null = null;

  for (let index = 0; index < maxSteps; index += 1) {
    const snapshot = await waitForApplyReady();

    if (snapshot.step === "challenge") {
      throw new AppError("SESSION_EXPIRED", sessionRemediation("Indeed"), {
        url: snapshot.url,
        hint: "Solve the challenge in the controlled browser, then retry.",
      });
    }
    if (snapshot.step === "closed") {
      throw new AppError("JOB_CLOSED", "Indeed reports this job as closed or no longer accepting applications.", {
        url: snapshot.url,
      });
    }
    if (snapshot.step === "already_applied") {
      return {
        ok: true,
        status: "already_applied",
        job: jobSummary(job),
        steps,
        message: "Indeed reports this job as already applied; nothing was submitted.",
      };
    }
    if (snapshot.step === "external") {
      return {
        ok: false,
        status: "external",
        job: jobSummary(job),
        steps,
        message: "Indeed redirected to the employer site; no application was submitted.",
      };
    }
    if (snapshot.step === "submitted") {
      submitted = snapshot;
      break;
    }

    const plan: StepPlan = planStep(snapshot, answers, {
      resumePath: snapshot.fields.some((field) => field.kind === "file") ? resumePath : undefined,
      overwritePrefilled: false,
    });

    if (plan.missing.length > 0) {
      return {
        ok: false,
        status: "needs_answers",
        job: jobSummary(job),
        steps,
        missing: plan.missing,
        preview: snapshot,
        message:
          "The application needs answers for required employer questions. Re-run with `answers` covering each question.",
      };
    }

    const counts = await executePlan(plan);
    await wait(900);
    const afterFill = await readApplySnapshot();
    if (afterFill.errors.length > 0) {
      throw new AppError("FORM_REJECTED", "Indeed rejected one or more answers on this step.", {
        url: afterFill.url,
        errors: afterFill.errors,
      });
    }

    steps.push({
      url: afterFill.url,
      step: afterFill.step,
      ...counts,
      errors: afterFill.errors,
    });

    if (afterFill.step === "review") {
      if (options.dry_run) {
        return {
          ok: true,
          status: "dry_run",
          job: jobSummary(job),
          steps,
          preview: afterFill,
          message: "Reached the review step without submitting. Re-run with dry_run=false to submit.",
        };
      }
      const submitButton = await waitForSubmitButton();
      if (!submitButton) {
        throw new AppError("UNSUPPORTED", "Review page has no enabled Submit application button.", {
          buttons: afterFill.buttons.map((button) => button.text),
          note: "Indeed keeps Submit disabled until its reCAPTCHA check completes or a section is completed.",
        });
      }
      await click(submitButton.selector);
      await wait(2000);
      submitted = await waitForSubmitted();
      if (submitted.step !== "submitted" && submitted.step !== "already_applied") {
        const verified = await verifyAppliedOnMyJobs(key);
        if (verified.applied) {
          submitted = {
            ...submitted,
            step: "submitted",
            body_text: `Verified in My Jobs → Applied: ${verified.entry?.status ?? "Applied"} (${verified.entry?.status_date ?? "today"}).`,
          };
        }
      }
      break;
    }

    const advanced = await clickForward();
    if (!advanced) {
      throw new AppError("UNSUPPORTED", `No forward button found on smart-apply step "${afterFill.step}".`, {
        url: afterFill.url,
        buttons: afterFill.buttons.map((button) => button.text),
      });
    }
    const next = await waitForStepChange(advanced.snapshot);
    if (next.url === afterFill.url && next.step === afterFill.step) {
      throw new AppError(
        "UNSUPPORTED",
        `Smart-apply step "${afterFill.step}" did not advance after clicking "${advanced.clicked}".`,
        {
          url: next.url,
          errors: next.errors,
          buttons: next.buttons.map((button) => button.text),
        },
      );
    }
  }

  if (!submitted) {
    return {
      ok: false,
      status: "needs_answers",
      job: jobSummary(job),
      steps,
      message: `Stopped after ${steps.length} step(s) without reaching a confirmation page.`,
    };
  }

  if (submitted.step !== "submitted" && submitted.step !== "already_applied") {
    throw new AppError("APPLICATION_REJECTED", "Indeed did not show a submission confirmation.", {
      url: submitted.url,
      text: submitted.body_text.slice(0, 1200),
    });
  }

  const submittedAt = nowIso();
  const resumeHash = hashFile(resumePath);
  const confirmation = submitted.body_text.slice(0, 2000);
  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: "indeed",
    site: SITE.origin,
    status: "submitted",
    job: {
      id: key,
      key,
      title: job.title,
      company: job.company,
      location: job.location,
      url: job.url,
    },
    application: {
      status: "submitted",
      submitted_at: submittedAt,
      apply_method: "indeed_smart_apply",
      confirmation_text: confirmation,
      resume: resumePath ? path.basename(resumePath) : null,
      resume_sha256: resumeHash,
      questions_answered: answers,
      steps_completed: steps,
    },
    extra: { confirmation_url: submitted.url },
    textLines: [
      `Submitted: ${submittedAt}`,
      `Method: Indeed smart apply`,
      `Resume: ${resumePath ? path.basename(resumePath) : "prefilled on Indeed"} (sha256 ${resumeHash ?? "n/a"})`,
      `Confirmation URL: ${submitted.url}`,
      "",
      "Confirmation text:",
      confirmation,
    ],
  });

  const tracker = appendApplicationRow({
    trackerPath: TRACKER_FILE,
    portal: "Indeed",
    company: job.company ?? "",
    title: job.title,
    jobId: key,
    status: "submitted",
    receiptPath: receipt.json,
    appliedAt: submittedAt,
    url: job.url,
  });

  return {
    ok: true,
    status: "submitted",
    job: jobSummary(job),
    steps,
    receipt,
    tracker,
    message: "Application submitted and receipt written.",
  };
}

export async function previewApplication(options: ApplyJobOptions): Promise<ApplyJobResult> {
  return applyToJob({ ...options, dry_run: true });
}
