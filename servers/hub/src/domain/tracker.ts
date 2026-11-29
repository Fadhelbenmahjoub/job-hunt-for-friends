import fs from "node:fs";
import { deadlineStatus, parseDate } from "job-application-core";
import { AppError } from "../util/errors.js";
import { FILES, LIMITS } from "../config.js";
import { parseTables, plainText, splitSections } from "../util/markdown.js";

export interface TrackerDeadline {
  id: string | null;
  institution: string | null;
  position: string | null;
  deadline: string;
  status: string;
  days_remaining: number | null;
  application_status: string | null;
  section: string;
}

function readTracker(): string {
  if (!fs.existsSync(FILES.tracker)) {
    throw new AppError("NOT_FOUND", `Tracker not found: ${FILES.tracker}`);
  }
  return fs.readFileSync(FILES.tracker, "utf8");
}

export function listTrackerSections(markdown: string): string[] {
  return splitSections(markdown)
    .filter((section) => section.level === 2)
    .map((section) => section.title);
}

export function getTracker(args: { section?: string } = {}): {
  path: string;
  sections: string[];
  content: string;
  truncated: boolean;
} {
  const markdown = readTracker();
  const sections = listTrackerSections(markdown);
  let content = markdown;
  if (args.section) {
    const needle = args.section.trim().toLowerCase();
    const picked = splitSections(markdown).filter(
      (section) => section.level >= 2 && section.title.toLowerCase().includes(needle),
    );
    if (picked.length === 0) {
      throw new AppError("NOT_FOUND", `No tracker section matches "${args.section}".`, { sections });
    }
    content = picked.map((section) => `${"#".repeat(section.level)} ${section.title}\n${section.body}`).join("\n");
  }
  return {
    path: FILES.tracker,
    sections,
    content: content.slice(0, LIMITS.maxTrackerChars),
    truncated: content.length > LIMITS.maxTrackerChars,
  };
}

function column(headers: string[], pattern: RegExp): number {
  return headers.findIndex((header) => pattern.test(header));
}

/** Read every tracker table that has a Deadline column. */
export function parseDeadlines(markdown: string, now: Date = new Date()): TrackerDeadline[] {
  const deadlines: TrackerDeadline[] = [];
  for (const section of splitSections(markdown)) {
    for (const table of parseTables(section.body)) {
      const deadlineIndex = column(table.headers, /deadline/i);
      if (deadlineIndex < 0) continue;
      const idIndex = column(table.headers, /^id$/i);
      const institutionIndex = column(table.headers, /institution|employer|company/i);
      const positionIndex = column(table.headers, /position|role/i);
      const statusIndex = column(table.headers, /status|notes/i);
      for (const row of table.rows) {
        const raw = plainText(row[deadlineIndex] ?? "");
        const match = /\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?/.exec(raw);
        if (!match) continue;
        const parsed = parseDate(match[0].replace(" ", "T"), "end");
        if (!parsed) continue;
        const state = deadlineStatus(parsed, now);
        const cell = (index: number): string | null => (index >= 0 ? plainText(row[index] ?? "") || null : null);
        deadlines.push({
          id: cell(idIndex),
          institution: cell(institutionIndex),
          position: cell(positionIndex),
          deadline: match[0],
          status: state.status,
          days_remaining: state.days_remaining,
          application_status: cell(statusIndex),
          section: section.title,
        });
      }
    }
  }
  return deadlines.sort((left, right) => left.deadline.localeCompare(right.deadline));
}

export function upcomingDeadlines(args: { includeClosed?: boolean } = {}): TrackerDeadline[] {
  const all = parseDeadlines(readTracker());
  return args.includeClosed ? all : all.filter((deadline) => deadline.status !== "closed");
}

export interface TrackerApplication {
  /** The tracker's own identifier, e.g. `BH-2026-10`. */
  id: string | null;
  company: string;
  title: string;
  /** Registration / dossier number when the table has one. */
  reference: string | null;
  applied_at: string | null;
  status: string | null;
  section: string;
}

/**
 * Applications that exist only in the hand-written part of the tracker.
 *
 * Several public-sector concours (a bank, OTD, ONTT, ...) were submitted before
 * the hub existed, so they have a tracker row and no receipt. `find_application`
 * used to search receipts only, and on 2026-11-23 it reported "not applied" for
 * a bank and OTD although both rows say Submitted. The summary table is the
 * authoritative record: read it, and only count rows that record a submission.
 */
export function parseTrackerApplications(markdown: string): TrackerApplication[] {
  const applications: TrackerApplication[] = [];
  const submitted = /\d{4}-\d{2}-\d{2}/;
  for (const section of splitSections(markdown)) {
    for (const table of parseTables(section.body)) {
      const idIndex = column(table.headers, /^id$/i);
      const companyIndex = column(table.headers, /institution|employer|company/i);
      const titleIndex = column(table.headers, /position|role/i);
      if (companyIndex < 0 || titleIndex < 0) continue;
      const referenceIndex = column(table.headers, /reference|registration|dossier/i);
      const appliedIndex = column(table.headers, /^applied/i);
      const statusIndex = column(table.headers, /status/i);
      const receiptIndex = column(table.headers, /receipt/i);
      for (const row of table.rows) {
        const cell = (index: number): string | null =>
          index >= 0 ? plainText(row[index] ?? "").replace(/^[`'"]+|[`'"]+$/g, "").trim() || null : null;
        // A row that links a receipt is already in the receipts folder: the
        // auto-recorded table must not report the same application twice.
        if (receiptIndex >= 0) {
          const receipt = plainText(row[receiptIndex] ?? "").replace(/[—–-]+/g, "").trim();
          if (receipt) continue;
        }
        const company = cell(companyIndex);
        const title = cell(titleIndex);
        if (!company || !title) continue;
        const applied = appliedIndex >= 0 ? plainText(row[appliedIndex] ?? "") : "";
        const status = cell(statusIndex);
        const statusText = status ?? "";
        if (/prepared|planned|not submitted|parked|withdraw/i.test(statusText)) continue;
        // Only a dated submission counts; a planned row keeps its deadline, not an application.
        if (!submitted.test(applied) && !/submit|sent|applied/i.test(statusText)) continue;
        const date = submitted.exec(applied)?.[0] ?? null;
        applications.push({
          id: cell(idIndex),
          company,
          title,
          reference: cell(referenceIndex),
          applied_at: date,
          status,
          section: section.title,
        });
      }
    }
  }
  return applications;
}
