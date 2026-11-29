import fs from "node:fs";
import path from "node:path";
import {
  appendApplicationRow,
  listReceipts,
  normalizeForSearch,
  normalizeUrl,
  writeReceipt,
} from "job-application-core";
import { AppError } from "../util/errors.js";
import { CHANNEL_LABEL, FILES, type ManualChannel } from "../config.js";
import { parseTrackerApplications } from "./tracker.js";

export interface ApplicationRecord {
  portal: string;
  job_id: string | null;
  title: string | null;
  company: string | null;
  location: string | null;
  url: string | null;
  status: string | null;
  applied_at: string | null;
  receipt: string;
  /** "json" receipts are machine-written; "document" receipts are saved PDFs. */
  receipt_type: "json" | "document";
  /** Portal confirmation PDF saved beside the canonical JSON receipt, when both exist for one submission. */
  evidence: string | null;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return result ? result : null;
}

function toIso(value: unknown, fallbackMs: number): string {
  const raw = text(value);
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date(fallbackMs).toISOString();
}

/** Saved PDF receipts are named "<Institution>-<year> - <position> - <reference>.pdf". */
export function parseDocumentReceiptName(fileName: string): { company: string | null; title: string | null; reference: string | null } {
  const stem = fileName.replace(/\.[a-z0-9]+$/i, "");
  const parts = stem.split(/\s+-\s+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return { company: null, title: stem || null, reference: null };
  const company = parts[0].replace(/-\d{4}$/, "").trim() || null;
  const reference = parts.length >= 3 ? parts[parts.length - 1] : null;
  const title = parts.slice(1, parts.length >= 3 ? -1 : undefined).join(" - ") || null;
  return { company, title, reference };
}

function portalDirs(): string[] {
  if (!fs.existsSync(FILES.receiptsRoot)) return [];
  return fs
    .readdirSync(FILES.receiptsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(FILES.receiptsRoot, entry.name));
}

/** Every application on record, across all portals and manual channels, newest first. */
export function collectApplications(): ApplicationRecord[] {
  const records: ApplicationRecord[] = [];
  for (const dir of portalDirs()) {
    const portal = path.basename(dir).toLowerCase();
    for (const receipt of listReceipts(dir)) {
      const job = (receipt.job ?? {}) as Record<string, unknown>;
      const application = (receipt.application ?? {}) as Record<string, unknown>;
      records.push({
        portal: text(receipt.portal)?.toLowerCase() ?? portal,
        job_id: text(job.id ?? job.key),
        title: text(job.title),
        company: text(job.company),
        location: text(job.location),
        url: text(job.url),
        status: text(application.status),
        applied_at: toIso(application.submitted_at ?? receipt.written_at, receipt._mtime_ms),
        receipt: receipt._file,
        receipt_type: "json",
        evidence: null,
      });
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.pdf$/i.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      const named = parseDocumentReceiptName(entry.name);
      // A portal PDF and the hub JSON for the same submission are one application:
      // the JSON stays canonical and carries the PDF as evidence (CGA, 2026-11-23).
      const canonical = records.find(
        (record) =>
          record.portal === portal &&
          record.receipt_type === "json" &&
          Boolean(named.reference) &&
          record.job_id === named.reference &&
          sameSubmissionCompany(named.company, record.company),
      );
      if (canonical) {
        canonical.evidence = file;
        continue;
      }
      records.push({
        portal,
        job_id: named.reference,
        title: named.title,
        company: named.company,
        location: null,
        url: null,
        status: "submitted",
        applied_at: fs.statSync(file).mtime.toISOString(),
        receipt: file,
        receipt_type: "document",
        evidence: null,
      });
    }
  }
  return records.sort((left, right) => String(right.applied_at).localeCompare(String(left.applied_at)));
}

/** Company names on a PDF receipt and its JSON twin are rarely spelled identically. */
function sameSubmissionCompany(left: string | null, right: string | null): boolean {
  if (!left || !right) return false;
  const a = normalizeForSearch(left);
  const b = normalizeForSearch(right);
  return a.includes(b) || b.includes(a);
}

/**
 * Pseudo-records for applications that live only in the hand-written tracker
 * table (older public-sector concours have a tracker row and no receipt).
 * Used by the duplicate check so a role already submitted to in 2026-11-14
 * cannot pass as new; not counted by `application_stats`, which reports receipts.
 */
export function trackerApplicationRecords(): ApplicationRecord[] {
  if (!fs.existsSync(FILES.tracker)) return [];
  let markdown: string;
  try {
    markdown = fs.readFileSync(FILES.tracker, "utf8");
  } catch {
    return [];
  }
  return parseTrackerApplications(markdown).map((entry) => ({
    portal: "tracker",
    job_id: entry.reference ?? entry.id,
    title: entry.title,
    company: entry.company,
    location: null,
    url: null,
    status: entry.status,
    applied_at: entry.applied_at ? `${entry.applied_at}T00:00:00.000Z` : null,
    receipt: FILES.tracker,
    receipt_type: "document",
    evidence: null,
  }));
}

export interface ApplicationFilter {
  portal?: string;
  query?: string;
  since?: string;
  limit?: number;
  offset?: number;
}

export function filterApplications(records: ApplicationRecord[], filter: ApplicationFilter): ApplicationRecord[] {
  const portal = filter.portal?.trim().toLowerCase();
  const needle = filter.query ? normalizeForSearch(filter.query) : "";
  let since: number | null = null;
  if (filter.since) {
    since = new Date(filter.since).getTime();
    if (Number.isNaN(since)) throw new AppError("INVALID_INPUT", `Invalid "since" date: ${filter.since}`);
  }
  return records.filter((record) => {
    if (portal && record.portal !== portal) return false;
    if (since !== null && new Date(String(record.applied_at)).getTime() < since) return false;
    if (needle) {
      const haystack = normalizeForSearch(
        [record.company, record.title, record.job_id, record.url, record.location].filter(Boolean).join(" "),
      );
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

const TITLE_STOPWORDS = new Set([
  "de", "des", "du", "la", "le", "les", "et", "en", "pour", "sur", "au", "aux",
  "the", "and", "with", "for", "of", "in", "at", "a", "an",
  "h", "f", "m", "w", "d", "hf", "fh",
]);

/**
 * Reduce a job title to comparable words: drop gender markers, seniority noise
 * and the location suffix boards append ("… | Tunis", "… - Nabeul").
 */
export function titleTokens(value: string): string[] {
  const cleaned = normalizeForSearch(value)
    .replace(/[|–—-].*$/, " ")
    .replace(/\((?:h\s*\/\s*f|f\s*\/\s*h|m\s*\/\s*w\s*\/\s*d)\)/g, " ")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ");
  return cleaned
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !TITLE_STOPWORDS.has(token));
}

/**
 * Canonical form for comparing titles: every dash, slash and punctuation run becomes one
 * space, so "Web Developper – Node.JS" and "Web Developper - Node.JS" are the same role.
 * Boards disagree about nothing more than the dash, and that difference used to let a role
 * already applied to pass as new (Tanit Web, 2026-11-19).
 */
export function normalizeTitle(value: string): string {
  return normalizeForSearch(value)
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
    .trim();
}

/** Share of the shorter title's words that also appear in the other title. */
export function titleOverlap(left: string, right: string): number {
  const a = new Set(titleTokens(left));
  const b = new Set(titleTokens(right));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

/**
 * Cross-portal duplicate check. Call it before applying anywhere: the same
 * employer often posts the same role on several boards.
 */
export function findApplications(
  records: ApplicationRecord[],
  args: { company?: string; title?: string; url?: string; job_id?: string },
): Array<ApplicationRecord & { match: string }> {
  const company = args.company ? normalizeForSearch(args.company) : "";
  const title = args.title ? normalizeForSearch(args.title) : "";
  const url = args.url ? normalizeUrl(args.url) : "";
  const jobId = args.job_id?.trim() ?? "";
  if (!company && !title && !url && !jobId) {
    throw new AppError("INVALID_INPUT", "Give at least one of company, title, url or job_id.");
  }
  const matches: Array<ApplicationRecord & { match: string }> = [];
  for (const record of records) {
    const reasons: string[] = [];
    if (url && record.url && normalizeUrl(record.url) === url) reasons.push("same url");
    if (jobId && record.job_id === jobId) reasons.push("same job id");
    const recordCompany = record.company ? normalizeForSearch(record.company) : "";
    const recordTitle = record.title ? normalizeForSearch(record.title) : "";
    const companyTokens = args.company ? titleTokens(args.company) : [];
    const recordCompanyTokens = record.company ? titleTokens(record.company) : [];
    const companyFuzzy =
      companyTokens.length >= 2 &&
      recordCompanyTokens.length >= 2 &&
      (() => {
        const a = new Set(companyTokens);
        const shared = recordCompanyTokens.filter((token) => a.has(token)).length;
        return shared / Math.min(companyTokens.length, recordCompanyTokens.length) >= 0.75;
      })();
    const companyHit = Boolean(
      company && recordCompany && (recordCompany.includes(company) || company.includes(recordCompany) || companyFuzzy),
    );
    // Fuzzy titles only count when both sides are specific enough; otherwise
    // "Développeur" would match every developer role at the company.
    const strongestTitle =
      title && record.title
        ? Math.min(titleTokens(args.title ?? "").length, titleTokens(record.title).length) >= 3 &&
          titleOverlap(record.title, args.title ?? "") >= 0.75
        : false;
    // Same title written with different punctuation: compare canonical forms, and only
    // allow containment when both sides carry three or more words (otherwise "developer"
    // matches every developer role at the company).
    const titleCanon = args.title ? normalizeTitle(args.title) : "";
    const recordTitleCanon = record.title ? normalizeTitle(record.title) : "";
    const canonHit =
      titleCanon.length > 0 &&
      recordTitleCanon.length > 0 &&
      (recordTitleCanon === titleCanon ||
        (recordTitleCanon.split(" ").length >= 3 &&
          titleCanon.split(" ").length >= 3 &&
          (recordTitleCanon.includes(titleCanon) || titleCanon.includes(recordTitleCanon))));
    const titleHit = Boolean(
      title && recordTitle && (recordTitle.includes(title) || title.includes(recordTitle) || canonHit || strongestTitle),
    );
    if (company && title) {
      if (companyHit && titleHit) reasons.push("same company and title");
      else if (companyHit) reasons.push("same company, different title");
    } else if (companyHit) {
      reasons.push("same company");
    } else if (titleHit) {
      reasons.push("same title");
    }
    if (reasons.length > 0) matches.push({ ...record, match: reasons.join("; ") });
  }
  return matches;
}

export function applicationStats(records: ApplicationRecord[]): {
  total: number;
  by_portal: Record<string, number>;
  by_day: Record<string, number>;
  first: string | null;
  latest: string | null;
} {
  const byPortal: Record<string, number> = {};
  const byDay: Record<string, number> = {};
  for (const record of records) {
    byPortal[record.portal] = (byPortal[record.portal] ?? 0) + 1;
    const day = String(record.applied_at).slice(0, 10);
    byDay[day] = (byDay[day] ?? 0) + 1;
  }
  const dates = records.map((record) => String(record.applied_at)).sort();
  return {
    total: records.length,
    by_portal: Object.fromEntries(Object.entries(byPortal).sort((a, b) => b[1] - a[1])),
    by_day: Object.fromEntries(Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0]))),
    first: dates[0] ?? null,
    latest: dates[dates.length - 1] ?? null,
  };
}

export interface RecordApplicationArgs {
  channel: ManualChannel;
  company: string;
  title: string;
  reference?: string;
  url?: string;
  location?: string;
  sent_to?: string;
  deadline?: string;
  applied_at?: string;
  status?: string;
  documents?: string[];
  notes?: string;
  allow_duplicate?: boolean;
}

/**
 * Record an application made outside the portal servers (email, careers page,
 * public-sector portal): writes a JSON + TXT receipt and one tracker row.
 */
export function recordApplication(args: RecordApplicationArgs): {
  receipt: { json: string; text: string };
  tracker: { appended: boolean; reason?: string };
} {
  const company = args.company.trim();
  const title = args.title.trim();
  if (!company || !title) throw new AppError("INVALID_INPUT", "company and title are required.");

  const existing = findApplications(collectApplications(), {
    company,
    title,
    url: args.url,
    job_id: args.reference,
  }).filter((record) => record.match !== "same company, different title");
  if (existing.length > 0 && !args.allow_duplicate) {
    throw new AppError(
      "ALREADY_APPLIED",
      `An application to ${company} for "${title}" is already on record. Pass allow_duplicate: true only if this is a different application.`,
      { existing: existing.map((record) => ({ portal: record.portal, receipt: record.receipt, match: record.match })) },
    );
  }

  const appliedAt = args.applied_at ? new Date(args.applied_at) : new Date();
  if (Number.isNaN(appliedAt.getTime())) throw new AppError("INVALID_INPUT", `Invalid applied_at: ${args.applied_at}`);
  const status = args.status?.trim() || "submitted";
  const dir = path.join(FILES.receiptsRoot, args.channel);
  const written = writeReceipt({
    dir,
    portal: args.channel,
    site: args.url ?? (args.sent_to ? `mailto:${args.sent_to}` : args.channel),
    job: {
      id: args.reference ?? null,
      title,
      company,
      location: args.location ?? null,
      url: args.url ?? null,
    },
    application: {
      status,
      submitted_at: appliedAt.toISOString(),
      channel: args.channel,
      sent_to: args.sent_to ?? null,
      deadline: args.deadline ?? null,
      documents: args.documents ?? [],
      notes: args.notes ?? null,
    },
    status,
    textLines: [
      `Channel: ${CHANNEL_LABEL[args.channel]}`,
      `Applied: ${appliedAt.toISOString()}`,
      `Status: ${status}`,
      ...(args.sent_to ? [`Sent to: ${args.sent_to}`] : []),
      ...(args.deadline ? [`Deadline: ${args.deadline}`] : []),
      ...(args.documents?.length ? [`Documents: ${args.documents.join(", ")}`] : []),
      ...(args.notes ? [`Notes: ${args.notes}`] : []),
    ],
  });

  const row = appendApplicationRow({
    trackerPath: FILES.tracker,
    portal: CHANNEL_LABEL[args.channel],
    company,
    title,
    jobId: args.reference ?? null,
    status,
    receiptPath: written.json,
    appliedAt: appliedAt.toISOString(),
    url: args.url,
    note: args.deadline ? `deadline ${args.deadline}` : undefined,
  });

  return {
    receipt: { json: written.json, text: written.text },
    tracker: { appended: row.appended, ...(row.reason ? { reason: row.reason } : {}) },
  };
}
