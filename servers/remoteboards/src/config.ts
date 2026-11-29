import type { SourceName } from "./domain/normalize.js";

export const SERVER = { name: "remoteboards-mcp", version: "1.0.0" } as const;

export const HTTP = {
  userAgent: "Mozilla/5.0 (personal job-search assistant; contact via GitHub)",
  timeoutMs: 20_000,
  attempts: 2,
  minGapMs: 300,
  /** Boards change slowly and ask not to be polled; repeated searches reuse the last answer. */
  cacheTtlMs: 10 * 60_000,
} as const;

export const LIMITS = { defaultLimit: 20, maxLimit: 50 } as const;

export interface SourceInfo {
  name: SourceName;
  title: string;
  site: string;
  endpoint: string;
  /** What the board asks of anyone who shows its jobs. */
  attribution: string;
  notes: string;
}

export const SOURCES: Record<SourceName, SourceInfo> = {
  himalayas: {
    name: "himalayas",
    title: "Himalayas",
    site: "https://himalayas.app",
    endpoint: "https://himalayas.app/jobs/api/search",
    attribution: "Jobs from Himalayas (himalayas.app). Link back to the Himalayas listing.",
    notes: "Lists the countries a job accepts, so eligibility for Tunisia is exact. Cached by the board for 24 hours.",
  },
  jobicy: {
    name: "jobicy",
    title: "Jobicy",
    site: "https://jobicy.com",
    endpoint: "https://jobicy.com/api/v2/remote-jobs",
    attribution: "Jobs from Jobicy (jobicy.com). Credit Jobicy and apply through the listing it serves.",
    notes: "Only jobs from the last 7 days. Geography is free text.",
  },
  remoteok: {
    name: "remoteok",
    title: "Remote OK",
    site: "https://remoteok.com",
    endpoint: "https://remoteok.com/api",
    attribution: "Jobs from Remote OK (remoteok.com). Link back with a followed link.",
    notes: "Latest ~100 jobs, tag-oriented. Salary is often missing.",
  },
  arbeitnow: {
    name: "arbeitnow",
    title: "Arbeitnow",
    site: "https://www.arbeitnow.com",
    endpoint: "https://www.arbeitnow.com/api/job-board-api",
    attribution: "Jobs from Arbeitnow (arbeitnow.com). Link back to the listing.",
    notes: "Germany and Europe. Mostly on-site; use remote_only. A work visa is usually needed from Tunisia.",
  },
};

export const SOURCE_NAMES = Object.keys(SOURCES) as SourceName[];
