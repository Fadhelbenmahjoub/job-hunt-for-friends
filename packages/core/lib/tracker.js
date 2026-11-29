import fs from "node:fs";
import path from "node:path";
import { nowIso } from "./dates.js";
import { markdownCell } from "./text.js";

export const AUTO_SECTION_TITLE = "## Auto-recorded applications (MCP)";
const AUTO_NOTE =
  "_Rows below are appended by the job-application MCP servers. Hand-written sections above are never modified._";
const TABLE_HEADER =
  "| Applied (UTC) | Portal | Company | Role | Job ID | Status | Receipt |\n" +
  "|---|---|---|---|---|---|---|";

/**
 * @typedef {Object} TrackerRowArgs
 * @property {string} trackerPath
 * @property {string} portal
 * @property {string} [company]
 * @property {string} [title]
 * @property {string | number | null} [jobId]
 * @property {string} [status]
 * @property {string} [receiptPath]
 * @property {string} [appliedAt]
 * @property {string} [url]
 * @property {string} [note]
 */

/**
 * Append one normalized row to the auto-generated tracker table.
 * Refuses duplicates (same portal + job id) and never rewrites user sections.
 *
 * @param {TrackerRowArgs} args
 * @returns {{appended: boolean, path: string, row: string, reason?: string}}
 */
export function appendApplicationRow(args) {
  const trackerPath = path.resolve(args.trackerPath);
  fs.mkdirSync(path.dirname(trackerPath), { recursive: true });

  return withFileLock(`${trackerPath}.lock`, () => {
    const exists = fs.existsSync(trackerPath);
    let content = exists ? fs.readFileSync(trackerPath, "utf8") : defaultTracker();
    content = content.replace(/\r\n/g, "\n");

    const portal = String(args.portal ?? "").trim() || "Unknown";
    const jobId = args.jobId === null || args.jobId === undefined ? "" : String(args.jobId).trim();
    const sectionStart = content.indexOf(AUTO_SECTION_TITLE);
    const section = sectionStart >= 0 ? content.slice(sectionStart) : "";

    if (jobId && hasDuplicateRow(section, portal, jobId)) {
      return {
        appended: false,
        path: trackerPath,
        row: "",
        reason: `A tracker row already exists for ${portal} job ${jobId}.`
      };
    }

    const appliedAt = args.appliedAt ?? nowIso();
    const receipt = args.receiptPath
      ? path.relative(path.dirname(trackerPath), path.resolve(args.receiptPath)).replace(/\\/g, "/")
      : "";
    const status = args.status ?? "submitted";
    const note = args.note ? ` ${markdownCell(args.note)}` : "";
    const row =
      `| ${markdownCell(appliedAt)} | ${markdownCell(portal)} | ${markdownCell(args.company)} | ` +
      `${markdownCell(args.title)} | ${markdownCell(jobId)} | ${markdownCell(status)}${note} | ` +
      `${receipt ? `[receipt](${receipt})` : "—"} |`;

    if (sectionStart < 0) {
      content = `${content.trimEnd()}\n\n${AUTO_SECTION_TITLE}\n\n${AUTO_NOTE}\n\n${TABLE_HEADER}\n${row}\n`;
    } else {
      content = insertRow(content, sectionStart, row);
    }

    content = touchLastUpdated(content);
    fs.writeFileSync(trackerPath, content, "utf8");
    return { appended: true, path: trackerPath, row };
  });
}

/**
 * @param {string} content
 * @param {number} sectionStart
 * @param {string} row
 * @returns {string}
 */
function insertRow(content, sectionStart, row) {
  const before = content.slice(0, sectionStart);
  let section = content.slice(sectionStart);
  if (!section.includes("| Applied (UTC) |")) {
    section = `${AUTO_SECTION_TITLE}\n\n${AUTO_NOTE}\n\n${TABLE_HEADER}\n${row}\n`;
    return `${before}${section}`;
  }
  const lines = section.split("\n");
  let lastTableLine = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim().startsWith("|")) lastTableLine = index;
  }
  if (lastTableLine < 0) {
    lines.push(row);
  } else {
    lines.splice(lastTableLine + 1, 0, row);
  }
  return `${before}${lines.join("\n").replace(/\n{3,}/g, "\n\n")}`;
}

/**
 * @param {string} section
 * @param {string} portal
 * @param {string} jobId
 * @returns {boolean}
 */
function hasDuplicateRow(section, portal, jobId) {
  for (const line of section.split("\n")) {
    if (!line.trim().startsWith("|")) continue;
    const cells = line.split("|").map((cell) => cell.trim());
    // cells[0] is empty because the line starts with "|".
    const rowPortal = unescapeCell(cells[2] ?? "");
    const rowJobId = unescapeCell(cells[5] ?? "");
    if (rowPortal.toLowerCase() === portal.toLowerCase() && rowJobId === jobId) return true;
  }
  return false;
}

/**
 * @param {string} value
 * @returns {string}
 */
function unescapeCell(value) {
  return value.replace(/\\\|/g, "|").trim();
}

/**
 * @param {string} content
 * @returns {string}
 */
function touchLastUpdated(content) {
  const today = nowIso().slice(0, 10);
  if (/^Last updated:.*$/m.test(content)) {
    return content.replace(/^Last updated:.*$/m, `Last updated: ${today} (auto)`);
  }
  return content;
}

/**
 * @returns {string}
 */
function defaultTracker() {
  return [
    "# Job Application Tracker",
    "",
    `Last updated: ${nowIso().slice(0, 10)} (auto)`,
    "",
    "This file is updated by the job-application MCP servers. It stores no passwords,",
    "OTP codes, CIN numbers or scanned identity documents.",
    ""
  ].join("\n");
}

/**
 * Read the auto-recorded rows for dashboards or resources.
 *
 * @param {string} trackerPath
 * @returns {string[]}
 */
export function readAutoRows(trackerPath) {
  const file = path.resolve(trackerPath);
  if (!fs.existsSync(file)) return [];
  const content = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const start = content.indexOf(AUTO_SECTION_TITLE);
  if (start < 0) return [];
  return content
    .slice(start)
    .split("\n")
    .filter((line) => line.trim().startsWith("|") && !/^\|\s*-+/.test(line.trim()))
    .slice(1);
}

/**
 * Best-effort cross-process lock using an exclusive lock file.
 *
 * @template T
 * @param {string} lockPath
 * @param {() => T} task
 * @returns {T}
 */
export function withFileLock(lockPath, task) {
  const deadline = Date.now() + 5000;
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockPath, "wx");
    } catch (error) {
      if (Date.now() > deadline) {
        // Stale lock: remove it and retry once.
        try {
          fs.unlinkSync(lockPath);
        } catch {
          // ignore
        }
        fd = fs.openSync(lockPath, "wx");
      } else {
        sleepSync(25);
      }
    }
  }
  try {
    fs.writeFileSync(fd, String(process.pid));
    return task();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
}

/**
 * Synchronous sleep without a busy CPU loop.
 *
 * @param {number} ms
 */
export function sleepSync(ms) {
  const buffer = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(buffer), 0, 0, ms);
}
