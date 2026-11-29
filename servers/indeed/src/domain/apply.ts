import { normalizeForSearch } from "job-application-core";

export type ApplyAnswer = { question_contains: string; answer: string };

export type ApplyStepName =
  | "contact"
  | "resume"
  | "questions"
  | "review"
  | "submitted"
  | "already_applied"
  | "external"
  | "closed"
  | "challenge"
  | "unknown";

export type ApplyFieldKind = "text" | "textarea" | "select" | "radio" | "checkbox" | "file";

export interface ApplyOption {
  label: string;
  value: string;
  selected: boolean;
  selector: string;
}

export interface ApplyField {
  index: number;
  kind: ApplyFieldKind;
  selector: string;
  name: string | null;
  id: string | null;
  question: string;
  required: boolean;
  value: string | null;
  options: ApplyOption[];
}

export interface ApplyButton {
  text: string;
  selector: string;
  disabled: boolean;
}

export interface ApplySnapshot {
  url: string;
  title: string;
  step: ApplyStepName;
  progress: string | null;
  heading: string | null;
  body_text: string;
  fields: ApplyField[];
  buttons: ApplyButton[];
  errors: string[];
  captcha: boolean;
}

export interface MissingAnswer {
  question: string;
  kind: ApplyFieldKind;
  options: string[];
}

export interface FieldAction {
  field: ApplyField;
  action: "fill" | "select" | "click" | "skip" | "needs_answer";
  value?: string;
  option?: ApplyOption;
}

export interface StepPlan {
  actions: FieldAction[];
  missing: MissingAnswer[];
}

/** Phrases that mean an application already exists for this job. */
const ALREADY_APPLIED = [
  /you(?:'ve| have) already applied/i,
  /application (?:was )?already submitted/i,
  /you applied (?:to|for) this job/i,
];

const CLOSED = [
  /no longer accepting applications/i,
  /this job has expired/i,
  /job (?:is )?no longer available/i,
  /this position has been filled/i,
];

const SUBMITTED = [
  /application (?:has been|was) submitted/i,
  /your application (?:has been|was) sent/i,
  /successfully applied/i,
  /application submitted/i,
  /thanks for applying/i,
  /you(?:'ve| have) applied/i,
  /applied today/i,
  /your application is on its way/i,
];

/**
 * Classify which stage of the Indeed smart-apply funnel a page represents.
 * URL wins over text because the review page also contains marketing copy.
 */
export function classifyApplyStep(url: string, text: string): ApplyStepName {
  const haystack = text ?? "";
  if (/just a moment|verify you are human|additional verification required/i.test(haystack)) return "challenge";
  if (!url.includes("smartapply.indeed.com") && /apply on company site/i.test(haystack)) return "external";
  for (const pattern of ALREADY_APPLIED) if (pattern.test(haystack)) return "already_applied";
  for (const pattern of CLOSED) if (pattern.test(haystack)) return "closed";
  for (const pattern of SUBMITTED) if (pattern.test(haystack)) return "submitted";
  if (/\/review-module/i.test(url)) return "review";
  if (/\/questions-module/i.test(url)) return "questions";
  if (/\/resume-module|\/resume\b/i.test(url)) return "resume";
  if (/post-apply|confirmation|submitted|success/i.test(url)) return "submitted";
  if (/preflight|contact|applybyapplyablejobid/i.test(url)) return "contact";
  return "unknown";
}

/**
 * Find the configured answer for a question. Matching is normalized so accents,
 * Arabic diacritics, punctuation and casing do not matter.
 */
export function resolveAnswer(question: string, answers: ApplyAnswer[]): string | null {
  const normalizedQuestion = normalizeForSearch(question);
  if (!normalizedQuestion) return null;
  let best: { answer: string; score: number } | null = null;
  for (const entry of answers) {
    const needle = normalizeForSearch(entry.question_contains);
    if (!needle) continue;
    if (normalizedQuestion === needle) return entry.answer;
    if (normalizedQuestion.includes(needle)) {
      const score = needle.length;
      if (!best || score > best.score) best = { answer: entry.answer, score };
    }
  }
  return best?.answer ?? null;
}

/**
 * Choose the radio/checkbox option that best matches a free-text answer.
 * Returns null when nothing matches so the caller can report it instead of
 * silently picking "No".
 */
export function matchOption(answer: string, options: ApplyOption[]): ApplyOption | null {
  const normalizedAnswer = normalizeForSearch(answer);
  if (!normalizedAnswer) return null;
  const selectable = options.filter((option) => !/^select/i.test(option.label.trim()));
  for (const option of selectable) {
    if (normalizeForSearch(option.label) === normalizedAnswer) return option;
  }
  for (const option of selectable) {
    const label = normalizeForSearch(option.label);
    if (!label) continue;
    if (label.includes(normalizedAnswer) || normalizedAnswer.includes(label)) return option;
  }
  const affirmative = /^(yes|y|true|oui|نعم)\b/.test(normalizedAnswer);
  const negative = /^(no|n|false|non|لا)\b/.test(normalizedAnswer);
  if (affirmative || negative) {
    const wanted = affirmative ? /^(yes|oui|نعم)\b/ : /^(no|non|لا)\b/;
    const found = selectable.find((option) => wanted.test(normalizeForSearch(option.label)));
    if (found) return found;
  }
  return null;
}

/** Pick the primary forward button on the current smart-apply page. */
export function forwardButton(buttons: ApplyButton[]): ApplyButton | null {
  const usable = buttons.filter((button) => !button.disabled);
  const preferred = [
    /^submit (?:your )?application$/i,
    /^submit$/i,
    /^continue to employer questions$/i,
    /^continue$/i,
    /^next$/i,
    /^review$/i,
    /^save and continue$/i,
  ];
  for (const pattern of preferred) {
    const match = usable.find((button) => pattern.test(button.text.trim()));
    if (match) return match;
  }
  return null;
}

/**
 * Build a deterministic fill plan for a smart-apply step. Unanswered required
 * fields become `missing` entries; nothing is ever guessed.
 */
export function planStep(
  snapshot: ApplySnapshot,
  answers: ApplyAnswer[],
  options: { resumePath?: string; overwritePrefilled?: boolean } = {},
): StepPlan {
  const actions: FieldAction[] = [];
  const missing: MissingAnswer[] = [];

  for (const field of snapshot.fields) {
    if (field.kind === "file") {
      if (options.resumePath) actions.push({ field, action: "fill", value: options.resumePath });
      else actions.push({ field, action: "skip" });
      continue;
    }

    if (!field.required && field.value && !options.overwritePrefilled) {
      actions.push({ field, action: "skip" });
      continue;
    }

    const answer = resolveAnswer(field.question, answers);
    if (answer === null) {
      if (field.required) {
        missing.push({
          question: field.question || field.name || `field ${field.index}`,
          kind: field.kind,
          options: field.options.map((option) => option.label),
        });
      }
      actions.push({ field, action: "skip" });
      continue;
    }

    if (field.kind === "select") {
      const option = matchOption(answer, field.options);
      if (option) actions.push({ field, action: "select", option });
      else if (field.required) {
        missing.push({
          question: field.question,
          kind: field.kind,
          options: field.options.map((option) => option.label),
        });
        actions.push({ field, action: "needs_answer" });
      } else actions.push({ field, action: "skip" });
      continue;
    }

    if (field.kind === "radio" || field.kind === "checkbox") {
      const option = matchOption(answer, field.options);
      if (option) actions.push({ field, action: "click", option });
      else if (field.required) {
        missing.push({
          question: field.question,
          kind: field.kind,
          options: field.options.map((option) => option.label),
        });
        actions.push({ field, action: "needs_answer" });
      } else actions.push({ field, action: "skip" });
      continue;
    }

    actions.push({ field, action: "fill", value: answer });
  }

  return { actions, missing };
}

/** True when a required field already carries a usable value. */
export function isPrefilled(field: ApplyField): boolean {
  if (field.kind === "radio" || field.kind === "checkbox") {
    return field.options.some((option) => option.selected);
  }
  return Boolean(field.value && field.value.trim());
}
