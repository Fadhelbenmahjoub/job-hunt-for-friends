// Pure mapping of the four public remote-job feeds to one shape. No network, no files.
import { htmlToText, truncate } from "job-application-core";

export type SourceName = "himalayas" | "jobicy" | "remoteok" | "arbeitnow";

export interface RemoteJob {
  /** "<source>:<id>", the handle get_job takes. */
  id: string;
  source: SourceName;
  title: string;
  company: string | null;
  /** Where the posting is shown on the source board (link back to it). */
  url: string;
  /** Where to apply. Often an employer or ATS page: use the hub's external_apply. */
  apply_url: string;
  location: string | null;
  remote: boolean;
  /** true: open to Tunisia or worldwide. false: a country list or region that excludes Tunisia. null: not stated. */
  eligible_for_tunisia: boolean | null;
  employment_type: string | null;
  seniority: string | null;
  salary: string | null;
  posted: string | null;
  tags: string[];
  summary: string;
}

export interface RemoteJobDetail extends RemoteJob {
  description: string;
}

// Numbers count too: Jobicy's job ids are numeric.
const clean = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
const orNull = (value: unknown): string | null => clean(value) || null;
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(clean).filter(Boolean) : []);

function isoFromEpoch(seconds: unknown): string | null {
  const n = Number(seconds);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null;
}

function isoFromText(value: unknown): string | null {
  const text = clean(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatSalary(
  min: unknown,
  max: unknown,
  currency: unknown,
  period: unknown,
): string | null {
  const low = Number(min);
  const high = Number(max);
  const hasLow = Number.isFinite(low) && low > 0;
  const hasHigh = Number.isFinite(high) && high > 0;
  if (!hasLow && !hasHigh) return null;
  const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const range = hasLow && hasHigh && low !== high ? `${money(low)}-${money(high)}` : money(hasLow ? low : high);
  const unit = clean(currency);
  const per = clean(period).toLowerCase();
  const periodLabel = per.startsWith("year") || per === "annual" ? "per year" : per.startsWith("month") ? "per month" : per.startsWith("hour") ? "per hour" : per;
  return [unit, range, periodLabel].filter(Boolean).join(" ");
}

const WORLDWIDE = /\b(anywhere|worldwide|world[- ]wide|global(ly)?|everywhere|any location|work from anywhere)\b/i;
const TUNISIA_OK = /\b(tunisia|tunisie|africa|mena|north africa)\b/i;
const VAGUE = /^(remote|n\/a|-|)$|\b(emea|europe\/africa|eu\/africa)\b/i;

/**
 * Location text -> eligibility for a candidate in Tunisia. Unknown stays null.
 * `restriction` says the text is the board's own "who may apply" field (Jobicy's jobGeo): then a named
 * country or region that is not Tunisia, Africa or worldwide really excludes Tunisia. Where the text is only a
 * free-text location (Remote OK: "Warsaw" may just be the head office), it proves nothing, so it stays null.
 */
export function eligibilityFromText(text: string | null, restriction = false): boolean | null {
  const value = clean(text);
  if (!value) return null;
  if (WORLDWIDE.test(value) || TUNISIA_OK.test(value)) return true;
  if (VAGUE.test(value)) return null;
  return restriction ? false : null;
}

/** Himalayas lists the countries a job accepts. Empty list means worldwide. */
export function eligibilityFromCountries(countries: string[]): boolean {
  return countries.length === 0 || countries.some((country) => /^tunisia$/i.test(country));
}

export function mapHimalayas(raw: Record<string, any>): RemoteJobDetail | null {
  const title = clean(raw.title);
  const guid = clean(raw.guid) || clean(raw.applicationLink);
  if (!title || !guid) return null;
  const countries = list(raw.locationRestrictions);
  const html = typeof raw.description === "string" ? raw.description : "";
  const location =
    countries.length === 0 ? "Worldwide" : countries.length > 6 ? `${countries.length} countries listed` : countries.join(", ");
  return {
    id: `himalayas:${guid}`,
    source: "himalayas",
    title,
    company: orNull(raw.companyName),
    url: guid,
    apply_url: clean(raw.applicationLink) || guid,
    location,
    remote: true,
    eligible_for_tunisia: eligibilityFromCountries(countries),
    employment_type: orNull(raw.employmentType),
    seniority: list(raw.seniority).join(", ") || null,
    salary: formatSalary(raw.minSalary, raw.maxSalary, raw.currency, raw.salaryPeriod),
    posted: isoFromEpoch(raw.pubDate),
    tags: list(raw.categories).slice(0, 12),
    summary: truncate(clean(raw.excerpt) || htmlToText(html), 400),
    description: truncate(htmlToText(html), 30_000),
  };
}

export function mapJobicy(raw: Record<string, any>): RemoteJobDetail | null {
  const title = clean(raw.jobTitle);
  const id = clean(raw.id) || clean(raw.jobSlug);
  const url = clean(raw.url);
  if (!title || !id || !url) return null;
  const geo = orNull(raw.jobGeo);
  const html = typeof raw.jobDescription === "string" ? raw.jobDescription : "";
  return {
    id: `jobicy:${id}`,
    source: "jobicy",
    title,
    company: orNull(raw.companyName),
    url,
    // Jobicy asks that application buttons point back at the listing it serves.
    apply_url: url,
    location: geo,
    remote: true,
    eligible_for_tunisia: eligibilityFromText(geo, true),
    employment_type: list(raw.jobType).join(", ") || null,
    seniority: orNull(raw.jobLevel),
    salary: formatSalary(raw.salaryMin, raw.salaryMax, raw.salaryCurrency, raw.salaryPeriod),
    posted: isoFromText(raw.pubDate),
    tags: list(raw.jobIndustry),
    summary: truncate(clean(raw.jobExcerpt) || htmlToText(html), 400),
    description: truncate(htmlToText(html), 30_000),
  };
}

export function mapRemoteOk(raw: Record<string, any>): RemoteJobDetail | null {
  // The first element of the feed is a legal notice without a position.
  const title = clean(raw.position);
  const id = clean(raw.id) || clean(raw.slug);
  const url = clean(raw.url) || clean(raw.apply_url);
  if (!title || !id || !url) return null;
  const location = orNull(raw.location);
  const html = typeof raw.description === "string" ? raw.description : "";
  return {
    id: `remoteok:${id}`,
    source: "remoteok",
    title,
    company: orNull(raw.company),
    url,
    apply_url: clean(raw.apply_url) || url,
    location,
    remote: true,
    eligible_for_tunisia: eligibilityFromText(location),
    employment_type: null,
    seniority: null,
    salary: formatSalary(raw.salary_min, raw.salary_max, "USD", "year"),
    posted: isoFromText(raw.date) ?? isoFromEpoch(raw.epoch),
    tags: list(raw.tags).slice(0, 12),
    summary: truncate(htmlToText(html), 400),
    description: truncate(htmlToText(html), 30_000),
  };
}

export function mapArbeitnow(raw: Record<string, any>): RemoteJobDetail | null {
  const title = clean(raw.title);
  const slug = clean(raw.slug);
  const url = clean(raw.url);
  if (!title || !slug || !url) return null;
  const html = typeof raw.description === "string" ? raw.description : "";
  return {
    id: `arbeitnow:${slug}`,
    source: "arbeitnow",
    title,
    company: orNull(raw.company_name),
    url,
    apply_url: url,
    location: orNull(raw.location),
    remote: raw.remote === true,
    // A German board: eligibility depends on a visa the posting may not mention.
    eligible_for_tunisia: null,
    employment_type: list(raw.job_types).join(", ") || null,
    seniority: null,
    salary: null,
    posted: isoFromEpoch(raw.created_at),
    tags: list(raw.tags).slice(0, 12),
    summary: truncate(htmlToText(html), 400),
    description: truncate(htmlToText(html), 30_000),
  };
}

export const MAPPERS: Record<SourceName, (raw: Record<string, any>) => RemoteJobDetail | null> = {
  himalayas: mapHimalayas,
  jobicy: mapJobicy,
  remoteok: mapRemoteOk,
  arbeitnow: mapArbeitnow,
};

export function toCard(job: RemoteJobDetail): RemoteJob {
  const { description: _description, ...card } = job;
  return card;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every word of the query must appear as a whole word in the title, tags or summary ("node" matches
 * "Node.js" but not "Enode" or "Nordics"). The company name is left out: a company called Laravel is not a
 * Laravel job.
 */
export function matchesQuery(job: RemoteJob, query: string | undefined): boolean {
  const words = clean(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${job.title} ${job.tags.join(" ")} ${job.summary}`.toLowerCase();
  return words.every((word) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, "u").test(haystack));
}

const dedupeKey = (job: RemoteJob) =>
  `${job.title}|${job.company ?? ""}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Same title and company on two boards is one job: keep the first, which is the richest source. */
export function dedupe(jobs: RemoteJob[]): RemoteJob[] {
  const seen = new Set<string>();
  return jobs.filter((job) => {
    const key = dedupeKey(job);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sortNewestFirst(jobs: RemoteJob[]): RemoteJob[] {
  return [...jobs].sort((a, b) => (b.posted ?? "").localeCompare(a.posted ?? ""));
}
