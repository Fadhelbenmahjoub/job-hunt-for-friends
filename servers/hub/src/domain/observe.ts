import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { normalizeForSearch } from "job-application-core";
import { AppError } from "../util/errors.js";
import { FILES, WORKSPACE_DIR } from "../config.js";
import { collectApplications, titleOverlap, type ApplicationRecord } from "./applications.js";

/** Portals that expose an application list we can read back. */
export const OBSERVABLE_PORTALS = ["tanitjobs", "keejob", "tunisiejob", "bayt"] as const;

interface RegistryEntry {
  key: string;
  dir: string;
  auth: string;
  portal?: string;
  site?: string;
}

export interface SiteApplication {
  id: string | null;
  title: string | null;
  company: string | null;
  url: string | null;
  date: string | null;
  status: string | null;
}

function registry(): RegistryEntry[] {
  const file = JSON.parse(fs.readFileSync(FILES.registry, "utf8")) as { servers: RegistryEntry[] };
  return file.servers;
}

function entryFor(portal: string): RegistryEntry {
  const needle = portal.trim().toLowerCase();
  const found = registry().find((server) => server.key === needle || server.portal === needle);
  if (!found) throw new AppError("INVALID_INPUT", `Unknown portal "${portal}". Known: ${OBSERVABLE_PORTALS.join(", ")}.`);
  if (found.auth === "none") throw new AppError("INVALID_INPUT", `${found.key} has no account, so it has no applications to read.`);
  return found;
}

async function browserUp(): Promise<boolean> {
  try {
    const response = await fetch(process.env.JOB_HUNT_BROWSER_URL || "http://127.0.0.1:7788/health", {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Run one read-only tool on another local server over stdio. */
async function callPortalTool(entry: RegistryEntry, tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
  if (entry.auth === "browser" && !(await browserUp())) {
    throw new AppError("UPSTREAM_UNAVAILABLE", "The browser controller is not running. Start it with `npm run browser`.", {
      portal: entry.key,
    });
  }
  const cwd = path.join(WORKSPACE_DIR, entry.dir);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(cwd, "dist", "index.js")],
    cwd,
    stderr: "pipe",
  });
  const client = new Client({ name: "hub-observe", version: "1.0.0" });
  try {
    await client.connect(transport);
    const result = (await client.callTool({ name: tool, arguments: args })) as { content?: Array<{ text?: string }> };
    const raw = result.content?.find((item) => typeof item.text === "string")?.text ?? "";
    return raw ? JSON.parse(raw) : null;
  } finally {
    await client.close().catch(() => undefined);
  }
}

function applicationId(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/(\d{5,})/);
  return match ? match[1] : null;
}

function hostOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * A back-filled receipt is a real application recorded with channel "direct" because the portal had no receipt.
 * It may carry the site id as a bare number, as "<portal>:<id>", or only inside its URL (job_id: null).
 * Only receipts whose URL points at the observed portal are treated as back-fills: a direct application to an
 * unrelated site must not be paired with a site row just because both mention a number.
 */
export function backfilledSiteId(record: ApplicationRecord, prefix: string, siteHost: string | null): string | null {
  if (record.portal !== "direct") return record.job_id;
  const id = record.job_id;
  if (id?.toLowerCase().startsWith(prefix)) return id.slice(prefix.length);
  if (siteHost && hostOf(record.url) === siteHost) return applicationId(record.url) ?? id;
  return id;
}

export function isBackfillForPortal(record: ApplicationRecord, prefix: string, siteHost: string | null): boolean {
  if (record.portal !== "direct") return false;
  if (record.job_id?.toLowerCase().startsWith(prefix)) return true;
  return Boolean(siteHost && hostOf(record.url) === siteHost);
}

function siteRows(payload: unknown): SiteApplication[] {
  const container = payload as Record<string, unknown> | null;
  const rows = Array.isArray(payload)
    ? payload
    : ((container?.applications ?? container?.items ?? container?.jobs ?? []) as unknown[]);
  return (rows as Array<Record<string, unknown>>).map((row) => {
    const url = row.url ? String(row.url) : null;
    return {
      id: row.id != null ? String(row.id) : row.job_id != null ? String(row.job_id) : applicationId(url),
      title: row.title ? String(row.title) : null,
      company: row.company ? String(row.company) : null,
      url,
      date: row.date ? String(row.date) : row.applied_at ? String(row.applied_at) : null,
      status: row.status ? String(row.status) : null,
    };
  });
}

/**
 * Pair each row the site lists with the receipts on disk. Pure, so it can be tested without a portal.
 *
 * An exact id match wins. Company + title is only the fallback (Keejob lists application ids, not job ids), and it is
 * never mixed with id matches: three postings of one role by one employer are three different applications.
 */
export function reconcileApplications(
  rows: SiteApplication[],
  records: ApplicationRecord[],
): {
  unrecorded: SiteApplication[];
  duplicateReceipts: Array<{ site_row: SiteApplication; receipts: string[] }>;
  notSeenOnSite: Array<{ job_id: string | null; title: string | null; company: string | null; receipt: string }>;
} {
  const unrecorded: SiteApplication[] = [];
  const duplicateReceipts: Array<{ site_row: SiteApplication; receipts: string[] }> = [];
  const seenReceipts = new Set<string>();
  for (const row of rows) {
    const rowTitle = row.title ?? "";
    const rowCompany = row.company ? normalizeForSearch(row.company) : "";
    const byId = records.filter((record) => Boolean(row.id && record.job_id && row.id === record.job_id));
    const matches = byId.length
      ? byId
      : records.filter((record) => {
          const sameCompany =
            rowCompany && record.company
              ? normalizeForSearch(record.company).includes(rowCompany) || rowCompany.includes(normalizeForSearch(record.company))
              : false;
          return Boolean(sameCompany && rowTitle && record.title && titleOverlap(record.title, rowTitle) >= 0.75);
        });
    for (const hit of matches) seenReceipts.add(hit.receipt);
    if (matches.length === 0) {
      unrecorded.push(row);
      continue;
    }
    // One site row, several JSON receipts for the same job: the application was recorded more than once.
    const json = matches.filter((match) => match.receipt_type === "json");
    if (json.length > 1 && new Set(json.map((match) => match.job_id)).size === 1) {
      duplicateReceipts.push({ site_row: row, receipts: json.map((match) => match.receipt) });
    }
  }

  const notSeenOnSite = records
    .filter((record) => record.receipt_type === "json" && record.job_id && !seenReceipts.has(record.receipt))
    .map((record) => ({
      job_id: record.job_id ?? null,
      title: record.title ?? null,
      company: record.company ?? null,
      receipt: record.receipt,
    }));
  return { unrecorded, duplicateReceipts, notSeenOnSite };
}

/**
 * Compare what a portal says the account applied to with the receipts on disk.
 * Read-only: it never writes a receipt or a tracker row.
 */
export async function observePortalApplications(portal: string): Promise<Record<string, unknown>> {
  const entry = entryFor(portal);
  const payload = await callPortalTool(entry, "list_applications");
  const rows = siteRows(payload);
  // Receipts of the portal itself, plus back-filled ones. A back-fill recorded with channel "direct" may carry the
  // site id as "<portal>:<id>", as a bare id, or only in its URL; match by URL host so unrelated direct applications
  // are not pulled into this portal's comparison.
  const prefix = `${entry.key}:`;
  const siteHost = hostOf(entry.site);
  const records = collectApplications()
    .filter((record) =>
      record.portal === entry.key ||
      record.portal === entry.portal ||
      record.job_id?.toLowerCase().startsWith(prefix) ||
      isBackfillForPortal(record, prefix, siteHost))
    .map((record) => ({ ...record, job_id: backfilledSiteId(record, prefix, siteHost) }));

  const { unrecorded, duplicateReceipts, notSeenOnSite } = reconcileApplications(rows, records);

  return {
    ok: true,
    portal: entry.key,
    on_site: rows.length,
    recorded: records.length,
    unrecorded_count: unrecorded.length,
    unrecorded,
    duplicate_receipts_count: duplicateReceipts.length,
    duplicate_receipts: duplicateReceipts,
    not_seen_on_site_count: notSeenOnSite.length,
    not_seen_on_site: notSeenOnSite,
    note:
      "Read-only comparison. An unrecorded row means the site shows an application with no receipt; record it with record_application (channel: direct) only after the human confirms. duplicate_receipts lists one site row backed by several receipts for the same job: the application was recorded twice, not sent twice; keep every receipt and add a withdrawn (duplicate) row instead of deleting one.",
  };
}
