import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { nowIso } from "./dates.js";
import { safeFilePart } from "./text.js";

export const RECEIPT_SCHEMA_VERSION = 1;

/**
 * @typedef {Object} ReceiptJob
 * @property {string | number | null} [id]
 * @property {string | null} [key]
 * @property {string | null} [title]
 * @property {string | null} [company]
 * @property {string | null} [location]
 * @property {string | null} [url]
 */

/**
 * @typedef {Object} WriteReceiptArgs
 * @property {string} dir
 * @property {string} portal
 * @property {string} site
 * @property {ReceiptJob} job
 * @property {Record<string, unknown>} application
 * @property {Record<string, unknown>} [extra]
 * @property {string[]} [textLines] Extra human-readable lines for the .txt receipt.
 * @property {string} [status] Short status used in the filename.
 */

/**
 * Write a JSON + TXT application receipt. Returns absolute paths and hashes so
 * callers can prove what was written.
 *
 * @param {WriteReceiptArgs} args
 * @returns {{json: string, text: string, json_sha256: string, text_sha256: string, written_at: string}}
 */
export function writeReceipt(args) {
  const dir = path.resolve(args.dir);
  fs.mkdirSync(dir, { recursive: true });

  const writtenAt = nowIso();
  const stamp = writtenAt.replace(/[:.]/g, "-");
  const company = safeFilePart(String(args.job.company ?? "company"), 50);
  const id = safeFilePart(String(args.job.id ?? args.job.key ?? "job"), 40);
  const status = safeFilePart(String(args.status ?? "submitted"), 20);
  const base = `${stamp}-${status}-${id}-${company}`;
  const jsonPath = path.join(dir, `${base}.json`);
  const textPath = path.join(dir, `${base}.txt`);

  const receipt = {
    schema_version: RECEIPT_SCHEMA_VERSION,
    receipt_type: "application",
    portal: args.portal,
    site: args.site,
    written_at: writtenAt,
    job: {
      id: args.job.id ?? null,
      key: args.job.key ?? null,
      title: args.job.title ?? null,
      company: args.job.company ?? null,
      location: args.job.location ?? null,
      url: args.job.url ?? null
    },
    application: args.application,
    ...(args.extra ?? {})
  };

  const json = `${JSON.stringify(receipt, null, 2)}\n`;
  fs.writeFileSync(jsonPath, json, "utf8");

  const lines = [
    `${String(args.portal).toUpperCase()} APPLICATION RECEIPT`,
    `Site: ${args.site}`,
    `Job: ${args.job.title ?? ""}`,
    `Company: ${args.job.company ?? ""}`,
    `Location: ${args.job.location ?? ""}`,
    `Job URL: ${args.job.url ?? ""}`,
    `Job ID: ${args.job.id ?? args.job.key ?? ""}`,
    `Written: ${writtenAt}`,
    ...(args.textLines ?? []).map((line) => String(line))
  ];
  const text = `${lines.join("\n")}\n`;
  fs.writeFileSync(textPath, text, "utf8");

  return {
    json: jsonPath,
    text: textPath,
    json_sha256: sha256File(jsonPath),
    text_sha256: sha256File(textPath),
    written_at: writtenAt
  };
}

/**
 * @param {string} filePath
 * @returns {string}
 */
export function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

/**
 * Read every valid application receipt in a directory, newest first.
 *
 * @param {string} dir
 * @returns {Array<Record<string, any> & {_file: string, _mtime_ms: number}>}
 */
export function listReceipts(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(root)) return [];
  const receipts = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".json")) continue;
    const file = path.join(root, entry.name);
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!data || typeof data !== "object") continue;
      if (data.receipt_type && data.receipt_type !== "application") continue;
      if (!data.job || typeof data.job !== "object") continue;
      const stat = fs.statSync(file);
      // Receipts written before schema v1 carry no portal: the folder name is the portal.
      const portal = data.portal ? String(data.portal) : path.basename(root).toLowerCase();
      receipts.push({ ...data, portal, _file: file, _mtime_ms: stat.mtimeMs });
    } catch {
      // Ignore partial or non-receipt JSON files.
    }
  }
  return receipts.sort((left, right) => right._mtime_ms - left._mtime_ms);
}

/**
 * Find an existing receipt for a job. Used to refuse duplicate applications.
 *
 * @param {{dir: string, portal?: string, jobId?: string | number | null, jobKey?: string | null, jobUrl?: string | null}} args
 * @returns {Array<Record<string, any> & {_file: string}>}
 */
export function findReceiptsForJob(args) {
  const wantedId = args.jobId === null || args.jobId === undefined ? null : String(args.jobId);
  const wantedKey = args.jobKey ? String(args.jobKey) : null;
  const wantedUrl = args.jobUrl ? normalizeUrl(args.jobUrl) : null;
  const portal = args.portal ? String(args.portal).toLowerCase() : null;

  return listReceipts(args.dir).filter((receipt) => {
    if (portal && String(receipt.portal ?? "").toLowerCase() !== portal) return false;
    const job = receipt.job ?? {};
    if (wantedId && job.id !== null && job.id !== undefined && String(job.id) === wantedId) return true;
    if (wantedKey && job.key && String(job.key) === wantedKey) return true;
    if (wantedUrl && job.url && normalizeUrl(job.url) === wantedUrl) return true;
    return false;
  });
}

/**
 * @param {string} url
 * @returns {string}
 */
export function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    const removable = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "from", "vjk", "tk"];
    for (const key of removable) parsed.searchParams.delete(key);
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return String(url).trim();
  }
}

/**
 * @param {string} dir
 * @param {number} [limit]
 * @returns {Array<Record<string, any> & {_file: string}>}
 */
export function latestReceipts(dir, limit = 10) {
  return listReceipts(dir).slice(0, Math.max(1, limit));
}

/**
 * Render a compact receipt summary for MCP resources.
 *
 * @param {Record<string, any>} receipt
 * @returns {string}
 */
export function receiptSummaryLine(receipt) {
  const job = receipt.job ?? {};
  const application = receipt.application ?? {};
  return [
    receipt.written_at ?? "",
    receipt.portal ?? "",
    job.company ?? "",
    job.title ?? "",
    job.id ?? job.key ?? "",
    application.status ?? ""
  ].join(" | ");
}
