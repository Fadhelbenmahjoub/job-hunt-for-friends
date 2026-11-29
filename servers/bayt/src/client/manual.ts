import path from "node:path";
import {
  AppError,
  FORM_SNAPSHOT_SCRIPT,
  appendApplicationRow,
  findReceiptsForJob,
  hashFile,
  nowIso,
  runManualApply,
  writeReceipt,
  type FormSnapshot,
  type ManualApplyStep,
} from "job-application-core";
import { CV_FILE, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import { click, evaluate, fill, goto, select, setFiles, settle, tabs, useTab, wait } from "./browser.js";

export interface ManualJobRef {
  id: number | string;
  title: string;
  company: string | null;
  location: string | null;
  url: string;
}

export interface ManualApplyArgs {
  job: ManualJobRef;
  /** Page that hosts the application form/button. Defaults to the job page. */
  applyUrl?: string;
  answers?: Array<{ question_contains: string; answer: string }>;
  resumePath?: string;
  dryRun?: boolean;
  maxSteps?: number;
}

export interface ManualApplyOutcome {
  ok: boolean;
  status: "submitted" | "dry_run" | "needs_answers" | "needs_captcha" | "needs_email_verification" | "already_applied" | "closed";
  job: ManualJobRef;
  steps: ManualApplyStep[];
  missing?: Array<{ question: string; kind: string; options: string[] }>;
  preview?: { url: string; title: string; heading: string | null; fields: number };
  confirmation_text?: string;
  final_url?: string;
  receipt?: { json: string; text: string; json_sha256: string; text_sha256: string };
  tracker?: { appended: boolean; path: string; reason?: string };
  message: string;
}

/**
 * Build a driver over the controlled browser. `click` follows a tab opened by
 * `window.open`, which is how Bayt hands off to employer sites.
 */
function driver() {
  return {
    goto: async (url: string) => goto(url),
    snapshot: async () => evaluate<FormSnapshot>(FORM_SNAPSHOT_SCRIPT),
    fill: async (selector: string, value: string) => fill(selector, value),
    select: async (selector: string, option: { value?: string; label?: string }) =>
      select(selector, option.value ?? option.label ?? ""),
    click: async (selector: string) => {
      const before = await tabs();
      await click(selector);
      await wait(700);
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

/** Shorten a snapshot for tool output: never dump the whole page. */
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

/**
 * Apply through a form the portal does not expose as an API: Bayt "Apply now"
 * on an external employer site, or any multi-step HTML form.
 */
export async function applyManual(args: ManualApplyArgs): Promise<ManualApplyOutcome> {
  const job = args.job;

  const existing = findReceiptsForJob({
    dir: RECEIPT_DIR,
    portal: "bayt",
    jobId: job.id,
    jobUrl: job.url,
  });
  if (existing.length > 0) {
    return {
      ok: true,
      status: "already_applied",
      job,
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

  const result = await runManualApply(driver(), {
    url: args.applyUrl ?? job.url,
    answers: args.answers ?? [],
    resumePath: args.resumePath ?? CV_FILE,
    dryRun: args.dryRun ?? false,
    maxSteps: args.maxSteps ?? 12,
    portal: SITE.name,
  });

  if (result.status === "already_applied" || result.status === "closed") {
    return {
      ok: true,
      status: result.status,
      job,
      steps: result.steps,
      final_url: result.final_url,
      message: `The application page reports the job as ${result.status.replace("_", " ")}.`,
    };
  }

  if (result.status === "needs_answers") {
    return {
      ok: false,
      status: "needs_answers",
      job,
      steps: result.steps,
      missing: result.missing,
      preview: result.preview ? previewOf(result.preview) : undefined,
      final_url: result.final_url,
      message: "Required questions have no answer. Re-run with answers; nothing was submitted.",
    };
  }

  if (result.status === "needs_captcha") {
    return {
      ok: false,
      status: "needs_captcha",
      job,
      steps: result.steps,
      preview: result.preview ? previewOf(result.preview) : undefined,
      final_url: result.final_url,
      message:
        "The form is filled but the page is protected by a captcha. Ask the human to solve it in the controlled browser and press the final button; nothing was submitted.",
    };
  }

  if (result.status === "needs_email_verification") {
    return {
      ok: false,
      status: "needs_email_verification",
      job,
      steps: result.steps,
      confirmation_text: result.confirmation_text,
      final_url: result.final_url,
      message:
        "The employer's site mailed a verification link and holds the application until it is clicked. Nothing is complete yet: open the email, click the link, then record the application.",
    };
  }

  if (result.status === "dry_run") {
    return {
      ok: true,
      status: "dry_run",
      job,
      steps: result.steps,
      preview: result.preview ? previewOf(result.preview) : undefined,
      final_url: result.final_url,
      message: "Reached the end of the form without submitting. Re-run with dry_run=false to submit.",
    };
  }

  const submittedAt = nowIso();
  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: "bayt",
    site: SITE.origin,
    status: "submitted",
    job: { ...job },
    application: {
      status: "submitted",
      submitted_at: submittedAt,
      apply_method: "manual_form",
      start_url: args.applyUrl ?? job.url,
      final_url: result.final_url ?? null,
      resume: path.basename(args.resumePath ?? CV_FILE),
      resume_sha256: hashFile(args.resumePath ?? CV_FILE),
      answers_used: (args.answers ?? []).map((answer) => answer.question_contains),
      confirmation_text: result.confirmation_text?.slice(0, 1500) ?? null,
    },
    textLines: [
      `Submitted: ${submittedAt}`,
      "Method: manual form (portal hand-off / external employer site)",
      `Start: ${args.applyUrl ?? job.url}`,
      `Final: ${result.final_url ?? "n/a"}`,
      `Resume: ${path.basename(args.resumePath ?? CV_FILE)}`,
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
    note: "manual form",
  });

  return {
    ok: true,
    status: "submitted",
    job,
    steps: result.steps,
    confirmation_text: result.confirmation_text?.slice(0, 1000),
    final_url: result.final_url,
    receipt,
    tracker,
    message: "Application submitted through the form and receipt written.",
  };
}

/**
 * Inspect an application form without submitting. Useful before a manual run:
 * shows the questions, which ones are required, and which are unanswered.
 */
export async function previewManual(args: Omit<ManualApplyArgs, "dryRun">): Promise<ManualApplyOutcome> {
  return applyManual({ ...args, dryRun: true });
}

/** Guard for tools that must not silently submit. */
export function assertConfirmed(dryRun: boolean | undefined, confirmed: boolean | undefined): void {
  if (!dryRun && !confirmed) {
    throw new AppError(
      "INVALID_INPUT",
      "Live submission requires confirm=true. Call preview_manual_application first to inspect the form.",
    );
  }
}
