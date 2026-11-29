export type ErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "UPSTREAM_UNAVAILABLE"
  | "PARSE_FAILED"
  | "RATE_LIMITED"
  | "SESSION_EXPIRED"
  | "JOB_EXPIRED"
  | "JOB_CLOSED"
  | "ALREADY_APPLIED"
  | "APPLICATION_REJECTED"
  | "FORM_REJECTED"
  | "MISSING_ANSWERS"
  | "NEEDS_ONBOARDING"
  | "EXTERNAL_APPLICATION"
  | "RECEIPT_ERROR"
  | "TRACKER_ERROR"
  | "UNSUPPORTED";

export declare const ERROR_CODES: Readonly<Record<ErrorCode, ErrorCode>>;

export declare class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;
  constructor(code: ErrorCode, message: string, details?: unknown);
}

export declare function isAppError(error: unknown): error is AppError;

export declare function toErrorPayload(error: unknown): {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};

export declare function sessionRemediation(portal: string, cookieFile?: string): string;

export declare function decodeEntities(input: string): string;
export declare function collapseWhitespace(input: string): string;
export declare function htmlToText(html: string): string;
export declare function stripHtml(html: string): string;
export declare function truncate(input: string, max: number): string;
export declare function absoluteUrl(url: string | undefined | null, base?: string): string | null;
export declare function normalizeForSearch(input: string): string;
export declare function containsNormalized(haystack: string, needle: string): boolean;
export declare function safeFilePart(input: string, max?: number): string;
export declare function hashFile(filePath: string): string | null;
export declare function sha256(input: string): string;
export declare function markdownCell(value: unknown): string;

export declare const TUNIS_OFFSET: "+01:00";
export declare const TUNIS_TIME_ZONE: "Africa/Tunis";

export type DeadlineStatusName = "open" | "closing_soon" | "closed" | "unknown";

export declare function parseDate(
  value: string | number | Date | null | undefined,
  boundary?: "start" | "end"
): Date | null;
export declare function toTunisIso(raw: string | null | undefined): string | null;
export declare function formatTunisIso(date: Date): string | null;
export declare function deadlineStatus(
  deadline: string | Date | null | undefined,
  now?: Date
): { status: DeadlineStatusName; days_remaining: number | null };
export declare function formatDateOnly(value: string | Date | null | undefined, timeZone?: string): string | null;
export declare function nowIso(): string;
export declare function formatHours(hours: number): string;

export interface ReceiptJob {
  id?: string | number | null;
  key?: string | null;
  title?: string | null;
  company?: string | null;
  location?: string | null;
  url?: string | null;
}

export interface WriteReceiptArgs {
  dir: string;
  portal: string;
  site: string;
  job: ReceiptJob;
  application: Record<string, unknown>;
  extra?: Record<string, unknown>;
  textLines?: string[];
  status?: string;
}

export interface ReceiptWriteResult {
  json: string;
  text: string;
  json_sha256: string;
  text_sha256: string;
  written_at: string;
}

export declare const RECEIPT_SCHEMA_VERSION: 1;

export declare function writeReceipt(args: WriteReceiptArgs): ReceiptWriteResult;
export declare function sha256File(filePath: string): string;
export type StoredReceipt = Record<string, any> & { _file: string; _mtime_ms: number };

export declare function listReceipts(dir: string): StoredReceipt[];
export declare function findReceiptsForJob(args: {
  dir: string;
  portal?: string;
  jobId?: string | number | null;
  jobKey?: string | null;
  jobUrl?: string | null;
}): StoredReceipt[];
export declare function normalizeUrl(url: string): string;
export declare function latestReceipts(dir: string, limit?: number): StoredReceipt[];
export declare function receiptSummaryLine(receipt: Record<string, any>): string;

export declare const AUTO_SECTION_TITLE: "## Auto-recorded applications (MCP)";

export interface TrackerRowArgs {
  trackerPath: string;
  portal: string;
  company?: string;
  title?: string;
  jobId?: string | number | null;
  status?: string;
  receiptPath?: string;
  appliedAt?: string;
  url?: string;
  note?: string;
}

export declare function appendApplicationRow(args: TrackerRowArgs): {
  appended: boolean;
  path: string;
  row: string;
  reason?: string;
};
export declare function readAutoRows(trackerPath: string): string[];
export declare function withFileLock<T>(lockPath: string, task: () => T): T;
export declare function sleepSync(ms: number): void;

export interface CookieRecord {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expirationDate?: number;
}

export declare function loadCookieJar(file: string): CookieRecord[];
export declare function cookieHeader(cookies: CookieRecord[]): string;
export declare function cookieValue(cookies: CookieRecord[], name: string): string | null;
export declare function sessionReport(args: {
  file: string;
  portal: string;
  required?: string[];
  maxAgeHours?: number;
}): {
  ok: boolean;
  portal: string;
  file: string;
  exists: boolean;
  age_hours: number | null;
  cookie_count: number;
  required_present: string[];
  required_missing: string[];
  expired: number;
  warnings: string[];
  remediation: string;
};
export declare function assertRequiredCookies(
  cookies: CookieRecord[],
  required: string[],
  portal: string,
  file?: string
): void;

export declare class RateLimiter {
  constructor(options?: { maxConcurrency?: number; minGapMs?: number });
  run<T>(task: () => Promise<T>): Promise<T>;
}
export declare function sleep(ms: number): Promise<void>;
export declare function withRetry<T>(
  task: () => Promise<T>,
  options?: {
    attempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    shouldRetry?: (error: unknown) => boolean;
  }
): Promise<T>;

export interface DoctorCheck {
  name: string;
  status: "ok" | "warn" | "fail";
  detail: string;
  path?: string;
}

export declare function fileCheck(args: {
  name: string;
  path: string;
  required?: boolean;
  maxAgeDays?: number;
  kind?: "file" | "dir";
}): DoctorCheck;
export declare function browserCheck(args: { url: string }): Promise<DoctorCheck>;
export declare function summarizeChecks(checks: DoctorCheck[]): {
  ok: boolean;
  failed: string[];
  warnings: string[];
  checks: DoctorCheck[];
};

export type FormFieldKind = "text" | "textarea" | "select" | "radio" | "checkbox" | "file";

export interface FormOption {
  label: string;
  value: string;
  selected: boolean;
  selector: string;
}

export interface FormField {
  index: number;
  kind: FormFieldKind;
  selector: string;
  name: string | null;
  id: string | null;
  question: string;
  required: boolean;
  value: string | null;
  options: FormOption[];
  /** False when the input is on the page but not on screen (file inputs are listed either way). */
  visible?: boolean;
  /** True for a <select multiple> (languages known, skills): an answer may name several options. */
  multiple?: boolean;
  /** Digits of the dial code the page already shows beside a phone input ("216" for "(+216)"), else null. */
  dialCode?: string | null;
}

export interface FormButton {
  text: string;
  selector: string;
  disabled: boolean;
}

export interface FormSnapshot {
  url: string;
  title: string;
  heading: string | null;
  body_text: string;
  fields: FormField[];
  buttons: FormButton[];
  captcha: boolean;
}

export interface QuestionAnswer {
  question_contains: string;
  answer: string;
}

export type FormStepName =
  | "form"
  | "review"
  | "submitted"
  | "already_applied"
  | "challenge"
  | "closed"
  | "unknown";

export declare const FORM_SNAPSHOT_SCRIPT: string;
export declare function selectorForTarget(target: string): string;
export declare function classifyFormStep(url: string, text: string): FormStepName;
export declare function resolveAnswer(question: string, answers: QuestionAnswer[]): string | null;
export declare function matchOption(answer: string, options: FormOption[]): FormOption | null;
export declare function forwardButton(buttons: FormButton[]): FormButton | null;
export declare function stripDialCode(answer: string, dialCode?: string | null): string;
/** Script that sets a date in a read-only picker input; it returns `{ ok, value }` or `{ ok: false, reason }`. */
export declare function dateInputScript(selector: string, answer: string): string;

export interface FormFillAction {
  field: FormField;
  action: "fill" | "select" | "click" | "skip" | "needs_answer";
  value?: string;
  option?: FormOption;
  /** Every option to pick on a <select multiple>; `option` is the first of them. */
  options?: FormOption[];
}

export interface FormPlan {
  actions: FormFillAction[];
  missing: Array<{ question: string; kind: string; options: string[] }>;
}

/** Fields a person could fill now: a file input counts only when it is on screen. */
export declare function fillableFields(snapshot: { fields?: FormField[] }): FormField[];
export declare function planFormStep(
  snapshot: Pick<FormSnapshot, "fields">,
  answers: QuestionAnswer[],
  options?: { resumePath?: string; photoPath?: string; overwritePrefilled?: boolean }
): FormPlan;

export interface ManualApplyDriver {
  goto(url: string): Promise<unknown>;
  newTab?(url: string): Promise<unknown>;
  snapshot(): Promise<FormSnapshot>;
  fill(selector: string, value: string): Promise<unknown>;
  select(
    selector: string,
    option: { value?: string; label?: string; options?: Array<{ value?: string; label?: string }> }
  ): Promise<unknown>;
  click(selector: string): Promise<unknown>;
  upload(selector: string, files: string[]): Promise<unknown>;
  wait(ms: number): Promise<unknown>;
  settle?(): Promise<unknown>;
}

export interface ManualApplyOptions {
  url: string;
  answers?: QuestionAnswer[];
  resumePath?: string;
  photoPath?: string;
  dryRun?: boolean;
  resume?: boolean;
  isolatedTab?: boolean;
  submitOnly?: boolean;
  maxSteps?: number;
  portal?: string;
  submitLabel?: string;
  prepare?(driver: ManualApplyDriver): Promise<void>;
}

export interface ManualApplyStep {
  url: string;
  step: FormStepName;
  filled: number;
  clicked: number;
  uploaded: number;
  skipped: number;
  errors: string[];
}

export declare function runManualApply(
  driver: ManualApplyDriver,
  options: ManualApplyOptions
): Promise<{
  status: "submitted" | "dry_run" | "needs_answers" | "needs_captcha" | "needs_account" | "needs_email_verification" | "submit_no_effect" | "already_applied" | "closed";
  steps: ManualApplyStep[];
  missing?: Array<{ question: string; kind: string; options: string[] }>;
  preview?: FormSnapshot;
  confirmation_text?: string;
  final_url?: string;
  sign_in_url?: string;
  ats?: string | null;
}>;

/** Workspace root (JOB_HUNT_HOME): holds servers/, packages/ and tools/. */
export declare const WORKSPACE_ROOT: string;
/** Private data home (JOB_HUNT_DATA): receipts, sessions, vault, profile, tracker. */
export declare const DATA_HOME: string;
export declare const CV_HOME: string;
export declare const DOCUMENTS_HOME: string;
export declare const BROWSER_URL: string;
export declare const paths: Readonly<{
  workspace: string;
  data: string;
  documents: string;
  tracker: string;
  profile: string;
  personalInfo: string;
  vault: string;
  receiptsRoot: string;
  sessionsRoot: string;
  stateRoot: string;
  cvEnglish: string;
  cvFrench: string;
  cvCompact: string;
  photo: string;
  browserToken: string;
}>;
export declare function receiptDir(portal: string): string;
export declare function cookieFile(portal: string): string;
export declare function stateFile(name: string): string;
export declare function envPath(variable: string, fallback: string): string;

export interface BrowserPage {
  ok?: boolean;
  url: string;
  title: string;
}
export interface BrowserClient {
  url: string;
  health(): Promise<{ ok: boolean; url?: string; title?: string; browser?: string }>;
  state(): Promise<BrowserPage & { activeIndex: number; tabs: Array<{ index: number; url: string; title: string }> }>;
  goto(url: string, waitUntil?: string): Promise<BrowserPage>;
  /** Navigate; throws SESSION_EXPIRED when a human-verification page is showing. */
  open(url: string, portal?: string): Promise<BrowserPage>;
  text(maxChars?: number): Promise<BrowserPage & { text: string; truncated: boolean }>;
  html(maxChars?: number): Promise<BrowserPage & { html: string; truncated: boolean }>;
  evaluate<T = unknown>(script: string): Promise<T>;
  click(selector: string, force?: boolean, timeout?: number): Promise<unknown>;
  fill(selector: string, value: string): Promise<unknown>;
  type(selector: string, value: string, delay?: number): Promise<unknown>;
  select(
    selector: string,
    option: string | { value?: string; label?: string; options?: Array<{ value?: string; label?: string }> }
  ): Promise<unknown>;
  press(key: string): Promise<unknown>;
  waitFor(selector: string, timeout?: number): Promise<unknown>;
  wait(ms: number): Promise<unknown>;
  setFiles(selector: string, files: string[]): Promise<unknown>;
  setCookies(cookies: Array<Record<string, unknown>>): Promise<number>;
  /** Save the browser's cookies for one site to the portal's jar in the sessions folder. Returns names only. */
  exportCookies(url: string, file: string, names?: string[]): Promise<{ ok: boolean; file: string; count: number; names: string[] }>;
  screenshot(name: string, fullPage?: boolean): Promise<BrowserPage & { path: string }>;
  pdf(filePath: string): Promise<BrowserPage & { path: string }>;
  tabs(): Promise<{ activeIndex: number; tabs: Array<{ index: number; url: string; title: string }> }>;
  useTab(index: number): Promise<BrowserPage>;
}
export declare function createBrowserClient(options?: { url?: string; tokenFile?: string }): BrowserClient;
/** Load a saved cookie jar into the controlled browser. Returns the number of cookies set. */
export declare function restoreBrowserSession(client: BrowserClient, cookieFile: string): Promise<number>;
export declare function manualApplyDriver(client: BrowserClient): ManualApplyDriver;
