// Talking to the four public feeds. Read-only; every call has a timeout and one retry.
import { RateLimiter, withRetry } from "job-application-core";
import { HTTP, SOURCES } from "../config.js";
import {
  MAPPERS,
  type RemoteJobDetail,
  type SourceName,
} from "../domain/normalize.js";
import { AppError } from "../util/errors.js";

const limiter = new RateLimiter({ maxConcurrency: 2, minGapMs: HTTP.minGapMs });

interface CacheEntry {
  at: number;
  jobs: RemoteJobDetail[];
}
const cache = new Map<string, CacheEntry>();
/** Every job seen in this process, so get_job can answer without asking the board again. */
const seen = new Map<string, RemoteJobDetail>();

export function clearCache(): void {
  cache.clear();
  seen.clear();
}

async function getJson(url: string): Promise<unknown> {
  return withRetry(
    () =>
      limiter.run(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), HTTP.timeoutMs);
        try {
          const response = await fetch(url, {
            signal: controller.signal,
            headers: { "User-Agent": HTTP.userAgent, Accept: "application/json" },
          });
          if (response.status === 429) {
            throw new AppError("RATE_LIMITED", `${new URL(url).host} is rate limiting this client. Wait a few minutes.`);
          }
          if (!response.ok) {
            throw new AppError("UPSTREAM_UNAVAILABLE", `${new URL(url).host} answered HTTP ${response.status}.`);
          }
          try {
            return JSON.parse(await response.text()) as unknown;
          } catch {
            throw new AppError("PARSE_FAILED", `${new URL(url).host} did not return JSON.`);
          }
        } catch (error) {
          if (error instanceof AppError) throw error;
          const aborted = error instanceof Error && error.name === "AbortError";
          throw new AppError("UPSTREAM_UNAVAILABLE", aborted ? `${new URL(url).host} timed out.` : `${new URL(url).host} could not be reached.`);
        } finally {
          clearTimeout(timer);
        }
      }),
    {
      attempts: HTTP.attempts,
      shouldRetry: (error) => !(error instanceof AppError && (error.code === "RATE_LIMITED" || error.code === "PARSE_FAILED")),
    },
  );
}

function rows(payload: unknown, key: string): Record<string, any>[] {
  if (Array.isArray(payload)) return payload.filter((item): item is Record<string, any> => Boolean(item) && typeof item === "object");
  const inner = (payload as Record<string, unknown> | null)?.[key];
  return Array.isArray(inner) ? inner.filter((item): item is Record<string, any> => Boolean(item) && typeof item === "object") : [];
}

export interface FetchOptions {
  query?: string;
  pages?: number;
}

function urlFor(source: SourceName, options: FetchOptions, page: number): string {
  const base = SOURCES[source].endpoint;
  const query = options.query?.trim() ?? "";
  if (source === "himalayas") {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    // Server-side: only jobs open to Tunisia or to the whole world.
    params.set("country", "Tunisia");
    if (page > 1) params.set("page", String(page));
    return `${base}?${params}`;
  }
  if (source === "jobicy") {
    const params = new URLSearchParams({ count: "50" });
    // Jobicy's tag is one word; the rest of the query is matched locally.
    const tag = query.split(/\s+/)[0];
    if (tag) params.set("tag", tag);
    return `${base}?${params}`;
  }
  if (source === "arbeitnow") return page > 1 ? `${base}?page=${page}` : base;
  return base;
}

async function fetchSource(source: SourceName, options: FetchOptions): Promise<RemoteJobDetail[]> {
  const key = `${source}|${options.query ?? ""}|${options.pages ?? 1}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < HTTP.cacheTtlMs) return hit.jobs;
  const pages = Math.max(1, Math.min(options.pages ?? 1, 3));
  const collected: RemoteJobDetail[] = [];
  const listKey = source === "himalayas" || source === "jobicy" ? "jobs" : source === "arbeitnow" ? "data" : "";
  const pageCount = source === "jobicy" || source === "remoteok" ? 1 : pages;
  for (let page = 1; page <= pageCount; page += 1) {
    const payload = await getJson(urlFor(source, options, page));
    const items = rows(payload, listKey);
    for (const item of items) {
      const job = MAPPERS[source](item);
      if (job) collected.push(job);
    }
    if (items.length === 0) break;
  }
  for (const job of collected) seen.set(job.id, job);
  cache.set(key, { at: Date.now(), jobs: collected });
  return collected;
}

export interface SourceReport {
  source: SourceName;
  ok: boolean;
  count: number;
  error?: string;
}

/** Fetch several boards at once; one board failing never fails the search. */
export async function fetchSources(
  sources: SourceName[],
  options: FetchOptions,
): Promise<{ jobs: RemoteJobDetail[]; reports: SourceReport[] }> {
  const results = await Promise.all(
    sources.map(async (source): Promise<{ jobs: RemoteJobDetail[]; report: SourceReport }> => {
      try {
        const jobs = await fetchSource(source, options);
        return { jobs, report: { source, ok: true, count: jobs.length } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { jobs: [], report: { source, ok: false, count: 0, error: message } };
      }
    }),
  );
  return { jobs: results.flatMap((entry) => entry.jobs), reports: results.map((entry) => entry.report) };
}

/** One job by the id search_jobs returned. */
export async function getJob(id: string): Promise<RemoteJobDetail> {
  const known = seen.get(id);
  if (known) return known;
  const source = id.split(":", 1)[0] as SourceName;
  if (!(source in SOURCES)) {
    throw new AppError("INVALID_INPUT", `"${id}" is not a job id. Use the id from search_jobs, for example "himalayas:https://himalayas.app/...".`);
  }
  // Cold start: refetch the board's latest feed and look again.
  await fetchSource(source, {});
  const found = seen.get(id);
  if (!found) {
    throw new AppError("NOT_FOUND", `${id} is not in ${SOURCES[source].title}'s latest feed any more. It may be closed; run search_jobs again.`);
  }
  return found;
}
