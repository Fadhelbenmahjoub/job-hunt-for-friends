import { htmlToText, truncate } from "job-application-core";
import { JOB_TYPES, LIMITS, WORK_MODES } from "../config.js";

export interface JobCard {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  work_mode: string | null;
  job_type: string | null;
  posted: string | null;
  deadline: string | null;
  saved: boolean;
  applied: boolean;
  /** Where the application is really made: an employer or job-board page outside CareerOS. */
  apply_url: string | null;
  apply_email: string | null;
  source: string | null;
  excerpt: string;
}

export interface JobDetail extends Omit<JobCard, "excerpt"> {
  description: string;
  salary: string | null;
  experience_level: string | null;
  required_languages: string[];
  work_permit: string | null;
  tags: string[];
  application_status: string | null;
  how_to_apply: string;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function salary(job: any): string | null {
  if (!job.min_salary && !job.max_salary) return null;
  const range = [job.min_salary, job.max_salary].filter(Boolean).join(" - ");
  return [range, text(job.salary_currency), text(job.salary_period)].filter(Boolean).join(" ");
}

export function mapJobCard(job: any): JobCard {
  return {
    id: String(job.id),
    title: String(job.title ?? "").trim(),
    company: text(job.company_name),
    location: text(job.location),
    work_mode: text(job.remote),
    job_type: text(job.job_type),
    posted: text(job.posted_on),
    deadline: text(job.deadline),
    saved: Boolean(job.saved),
    applied: Boolean(job.applied),
    apply_url: text(job.linkedin_url),
    apply_email: text(job.application_email),
    source: text(job.source),
    excerpt: truncate(htmlToText(String(job.description ?? "")), 300),
  };
}

export function mapJobDetail(job: any): JobDetail {
  const { excerpt: _excerpt, ...card } = mapJobCard(job);
  const how = card.apply_email
    ? `Apply by email to ${card.apply_email} with the user's mail tool after they approve the text, then record it with the hub's record_application and call mark_applied here.`
    : card.apply_url
      ? "Applications are made on the employer's page (apply_url). Use the hub's external_apply with that URL (dry run first), then call mark_applied here."
      : "No application link is published for this job.";
  return {
    ...card,
    description: truncate(htmlToText(String(job.description ?? "")), LIMITS.maxDescriptionChars),
    salary: salary(job),
    experience_level: text(job.experience_level),
    required_languages: Array.isArray(job.required_languages) ? job.required_languages.map(String) : [],
    work_permit: text(job.work_permit_requirement),
    tags: Array.isArray(job.tags) ? job.tags.map((tag: any) => (typeof tag === "string" ? tag : tag?.name)).filter(Boolean) : [],
    application_status: text(job.application_status),
    how_to_apply: how,
  };
}

export interface SearchArgs {
  query?: string;
  work_mode?: (typeof WORK_MODES)[number];
  job_type?: (typeof JOB_TYPES)[number];
  location?: string;
  saved_only?: boolean;
  page?: number;
}

export function buildSearchQuery(args: SearchArgs): string {
  const params = new URLSearchParams();
  params.set("page", String(Math.min(Math.max(1, Math.trunc(args.page ?? 1)), LIMITS.maxPage)));
  if (args.saved_only) params.set("favorites", "true");
  if (args.query?.trim()) params.set("query", args.query.trim());
  if (args.work_mode) params.set("work_modes", args.work_mode);
  if (args.job_type) params.set("job_types", args.job_type);
  if (args.location?.trim()) params.set("locations", args.location.trim());
  return params.toString();
}

export interface TrackerEntry {
  id: string;
  status: string | null;
  type: string | null;
  company: string | null;
  industry: string | null;
  job_id: string | null;
  job_title: string | null;
  job_location: string | null;
  deadline: string | null;
  applied_at: string | null;
  contacts: number;
  updated: string | null;
}

export function mapTracker(entries: unknown): TrackerEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries.map((entry: any) => ({
    id: String(entry.id),
    status: text(entry.status),
    type: text(entry.type),
    company: text(entry.company?.name),
    industry: text(entry.company?.industry),
    job_id: text(entry.job?.id),
    job_title: text(entry.job?.title),
    job_location: text(entry.job?.location),
    deadline: text(entry.job?.deadline),
    applied_at: text(entry.job?.applied_at),
    contacts: Number(entry.count_of_contacts ?? 0),
    updated: text(entry.updated_at),
  }));
}

export function mapAccount(self: any): Record<string, unknown> {
  return {
    logged_in: Boolean(self?.id),
    user_id: self?.id ?? null,
    name: [self?.first_name, self?.last_name].filter(Boolean).join(" ") || null,
    email: self?.email ?? null,
    role: self?.role ?? null,
    program: self?.program ?? null,
    degree: self?.degree ?? null,
    university_country: self?.university_country ?? null,
    onboarding_completed: Boolean(self?.onboarding_completed),
  };
}

export function mapProfile(profile: any): Record<string, unknown> {
  const sections = profile?.sections && typeof profile.sections === "object" ? profile.sections : {};
  return {
    name: [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || null,
    email: profile?.email ?? null,
    summary: text(profile?.summary),
    completeness_percent: profile?.profile_completeness ?? null,
    visible_to: {
      employers: Boolean(profile?.show_to_employers),
      universities: Boolean(profile?.show_to_universities),
      alumni: Boolean(profile?.show_to_alumni),
      anyone_with_link: Boolean(profile?.show_with_link),
    },
    university: text(profile?.university?.name),
    sections: Object.fromEntries(
      Object.entries(sections).map(([name, value]) => [name, Array.isArray(value) ? value : value ?? null]),
    ),
    updated: text(profile?.updated_at),
  };
}
