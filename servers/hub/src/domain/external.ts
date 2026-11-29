import fs from "node:fs";
import path from "node:path";
import {
  createBrowserClient,
  manualApplyDriver,
  paths,
  runManualApply,
  safeFilePart,
  type QuestionAnswer,
} from "job-application-core";
import { AppError } from "../util/errors.js";
import { DATA_DIR, FILES } from "../config.js";
import { collectApplications, findApplications, recordApplication } from "./applications.js";
import { getProfile } from "./profile.js";

export const COVER_LETTER_DIR = path.join(DATA_DIR, "cover-letters");

function resolveResume(resume?: string): string {
  const file = !resume || resume === "english" ? paths.cvEnglish : resume === "french" ? paths.cvFrench : resume === "compact" ? paths.cvCompact : resume;
  if (!fs.existsSync(file)) throw new AppError("INVALID_INPUT", `Resume file not found: ${file}`);
  return file;
}

export interface ExternalApplyArgs {
  url: string;
  company: string;
  title: string;
  answers?: QuestionAnswer[];
  resume?: string;
  photo?: string;
  continue_tab?: boolean;
  new_tab?: boolean;
  submit_only?: boolean;
  dry_run?: boolean;
  max_steps?: number;
  source?: string;
}

/**
 * Apply on an employer's own site (the page a job board redirects to) by
 * driving the visible controlled browser. Dry run by default: it fills what it
 * can, reports the questions it cannot answer and never presses submit.
 */
export async function externalApply(args: ExternalApplyArgs): Promise<Record<string, unknown>> {
  let target: URL;
  try {
    target = new URL(args.url);
  } catch {
    throw new AppError("INVALID_INPUT", `Not a valid URL: ${args.url}`);
  }
  if (target.protocol !== "https:") throw new AppError("INVALID_INPUT", "Only https application pages are supported.");

  const earlier = findApplications(collectApplications(), { company: args.company, title: args.title, url: args.url }).filter(
    (record) =>
      record.match !== "same company, different title" &&
      // A withdrawn or unconfirmed attempt must never block a legitimate retry.
      !/withdrawn|confirmation not captured/i.test(String(record.status ?? "")),
  );
  if (earlier.length > 0) {
    throw new AppError("ALREADY_APPLIED", `An application to ${args.company} for "${args.title}" is already on record.`, {
      existing: earlier.map((record) => ({ portal: record.portal, receipt: record.receipt, match: record.match })),
    });
  }

  const resumePath = resolveResume(args.resume);
  const photoCandidate = args.photo ?? paths.photo;
  const photoPath = photoCandidate && fs.existsSync(photoCandidate) ? photoCandidate : undefined;

  // Workday job pages hide the real start box behind a popup; the "/apply"
  // route opens it directly and avoids the overlay that swallows clicks.
  if (/myworkdayjobs\.com$/i.test(target.hostname) && !/\/apply\/?$/i.test(target.pathname)) {
    target.pathname = `${target.pathname.replace(/\/$/, "")}/apply`;
  }
  const client = createBrowserClient();
  const health = await client.health();
  if (!health.ok) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The browser controller is not running. Start it with `npm run browser` in the job-hunt workspace.",
    );
  }
  const dryRun = args.dry_run !== false;
  const outcome = await runManualApply(manualApplyDriver(client), {
    url: target.toString(),
    answers: args.answers ?? [],
    resumePath,
    photoPath,
    dryRun,
    resume: args.continue_tab === true || args.submit_only === true,
    isolatedTab: args.new_tab !== false && args.continue_tab !== true && args.submit_only !== true,
    submitOnly: args.submit_only === true,
    maxSteps: args.max_steps,
    portal: target.hostname,
  });

  const base = {
    status: outcome.status,
    url: target.toString(),
    final_url: outcome.final_url ?? null,
    resume: path.basename(resumePath),
    steps: outcome.steps,
  };
  if (outcome.status === "needs_answers") {
    return {
      ...base,
      missing: outcome.missing ?? [],
      note: "The form asks questions with no answer yet. Get the answers from get_profile or from the human (never guess), then call again with answers: [{question_contains, answer}].",
    };
  }
  if (outcome.status === "submit_no_effect") {
    return {
      ...base,
      preview: outcome.preview ?? null,
      note: "The submit button was clicked but the page did not change: the site swallowed it (expired captcha, missing gesture or validation). Nothing was sent. Ask the human to press the final button in the controlled tab, then verify by email before recording.",
    };
  }
  if (outcome.status === "needs_account") {
    return {
      ...base,
      sign_in_url: outcome.sign_in_url ?? target.toString(),
      ats: outcome.ats ?? target.hostname,
      preview: outcome.preview ?? null,
      note: "The employer's ATS requires an account before the form. Ask the human to create or sign in to that account in the controlled browser (never type a password), then call again; the agent resumes from the first form page.",
    };
  }
  if (outcome.status === "needs_captcha") {
    return {
      ...base,
      preview: outcome.preview ?? null,
      note: "The form is filled but the page is protected by a captcha. Ask the human to solve it in the controlled browser window and click the final button, then verify the submission on the site and record it. Do not retry the POST blindly.",
    };
  }
  if (outcome.status === "needs_email_verification") {
    // The ATS holds the application until the candidate clicks the link it mailed. Record it as pending so the
    // duplicate guard sees it, and say plainly that the employer has received nothing yet.
    const recorded = recordApplication({
      channel: "direct",
      company: args.company,
      title: args.title,
      url: target.toString(),
      documents: [path.basename(resumePath)],
      status: "pending_email_verification",
      notes: [
        args.source ? `Found via ${args.source}.` : "",
        "The employer's ATS holds this application until the verification link in the email it sent is clicked.",
        `Page said: ${(outcome.confirmation_text ?? "").slice(0, 200)}`,
      ]
        .filter(Boolean)
        .join(" "),
      allow_duplicate: true,
    });
    return {
      ...base,
      confirmation_text: (outcome.confirmation_text ?? "").slice(0, 600),
      ...recorded,
      note: "NOT complete: the site mailed a verification link to the applicant. Open that email (Outlook folder Candidatures or inbox) and click the link, then check the page says the application was received. Until then the employer has nothing.",
    };
  }
  if (outcome.status === "dry_run") {
    return {
      ...base,
      preview: outcome.preview ?? null,
      note: "The form is filled in the controlled browser but NOT submitted. Show the human what will be sent; call again with dry_run: false to submit.",
    };
  }
  if (outcome.status === "already_applied") {
    return { ...base, note: "The employer site says an application already exists. Nothing was submitted." };
  }
  if (outcome.status !== "submitted") {
    return { ...base, note: "The application was not submitted." };
  }
  const recorded = recordApplication({
    channel: "direct",
    company: args.company,
    title: args.title,
    url: target.toString(),
    documents: [path.basename(resumePath)],
    notes: [args.source ? `Found via ${args.source}.` : "", `Confirmation: ${(outcome.confirmation_text ?? "").slice(0, 300)}`]
      .filter(Boolean)
      .join(" "),
    allow_duplicate: true,
  });
  return { ...base, confirmation_text: (outcome.confirmation_text ?? "").slice(0, 600), ...recorded };
}

/** Sections of the profile that are useful for writing, never identity numbers. */
const WRITING_SECTIONS = /education|language|keejob|preferences|contact|quick/i;
const WRITING_FIELDS = /name|email|mobile|phone|address|diploma|institution|graduation|pfe|average|toeic|english|french|arabic|title|headline|experience|skills|summary/i;

function recentLetters(limit: number): Array<{ portal: string; company: string | null; title: string | null; letter: string }> {
  const letters: Array<{ portal: string; company: string | null; title: string | null; letter: string }> = [];
  for (const record of collectApplications()) {
    if (record.receipt_type !== "json" || letters.length >= limit) continue;
    try {
      const application = JSON.parse(fs.readFileSync(record.receipt, "utf8")).application ?? {};
      const letter = application.cover_letter_text ?? application.comments ?? application.cover_letter;
      if (typeof letter === "string" && letter.trim().length > 200) {
        letters.push({ portal: record.portal, company: record.company, title: record.title, letter: letter.trim() });
      }
    } catch {
      // Skip unreadable receipts.
    }
  }
  return letters;
}

/** Everything a model needs to write a truthful, specific cover letter. */
export function coverLetterContext(args: { company: string; title: string; job_description: string; language?: string }): Record<string, unknown> {
  const profile = getProfile({ includeSensitive: false })
    .sections.filter((section) => WRITING_SECTIONS.test(section.section))
    .map((section) => ({
      section: section.section,
      fields: section.fields.filter((field) => !field.sensitive && WRITING_FIELDS.test(field.field)).map((field) => `${field.field}: ${field.value}`),
    }))
    .filter((section) => section.fields.length > 0);
  return {
    job: { company: args.company, title: args.title, description: args.job_description.trim().slice(0, 12_000) },
    language: args.language ?? "the language of the job posting (French for Tunisian French-language posts, English otherwise)",
    candidate_profile: profile,
    cv_files: { english: paths.cvEnglish, french: paths.cvFrench },
    profile_file: FILES.profile,
    previous_letters: recentLetters(2),
    rules: [
      "Use only facts found in candidate_profile, the CV or previous_letters. Never invent an employer, a degree, a date, a number or a skill.",
      "Open with the role and one concrete reason this candidate fits it; no generic praise of the company.",
      "Pick the 2-3 requirements that matter most in the description and answer each with a specific project or result.",
      "150-250 words, 3 short paragraphs plus a closing line with phone and email. Plain text, no Markdown.",
      "Match the language and formality of the posting. No clichés (passionate, dynamic, team player).",
      "If the role needs something the candidate lacks, do not claim it; emphasise the closest real experience.",
      "Show the final letter to the human before it is sent, then store it with save_cover_letter.",
    ],
  };
}

export function saveCoverLetter(args: { company: string; title: string; text: string; language?: string }): { path: string; characters: number } {
  const text = args.text.trim();
  if (text.length < 80) throw new AppError("INVALID_INPUT", "The cover letter is too short to save.");
  fs.mkdirSync(COVER_LETTER_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `${stamp}-${safeFilePart(args.company, 40)}-${safeFilePart(args.title, 60)}${args.language ? `-${safeFilePart(args.language, 5)}` : ""}.txt`;
  const file = path.join(COVER_LETTER_DIR, name);
  fs.writeFileSync(file, `${text}\n`, "utf8");
  return { path: file, characters: text.length };
}
