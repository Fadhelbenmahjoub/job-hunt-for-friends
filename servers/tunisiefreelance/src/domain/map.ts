import { htmlToText, truncate } from "job-application-core";
import { LIMITS, SITE } from "../config.js";

export interface JobCard {
  id: string;
  slug: string;
  url: string;
  title: string;
  category: string | null;
  subcategory: string | null;
  skills: string[];
  budget: string | null;
  budget_type: string | null;
  duration: string | null;
  experience_level: string | null;
  status: string | null;
  /** Proposals are paid with units: this many are spent by applying. */
  units_cost: number | null;
  proposals: string | null;
  client: string | null;
  client_verified: boolean;
  posted: string | null;
  excerpt: string;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function formatBudget(budget: any): string | null {
  if (!budget || typeof budget !== "object") return null;
  const currency = text(budget.currency) ?? "";
  const min = budget.amountMin;
  const max = budget.amountMax ?? budget.amount;
  if (!max && !min) return null;
  const range = min && max && min !== max ? `${min}-${max}` : String(max ?? min);
  return `${range} ${currency}${budget.budgetType === "hourly" ? "/h" : ""}`.trim();
}

export function mapJobCard(job: any): JobCard {
  const slug = String(job.slug ?? job._id ?? "");
  return {
    id: String(job._id ?? ""),
    slug,
    url: `${SITE.origin}/fr/jobs/${slug}`,
    title: String(job.title ?? "").trim(),
    category: text(job.category),
    subcategory: text(job.subcategory),
    skills: Array.isArray(job.skills) ? job.skills.map(String) : [],
    budget: formatBudget(job.budget),
    budget_type: text(job.budget?.budgetType),
    duration: text(job.estimatedDuration),
    experience_level: text(job.experienceLevel),
    status: text(job.status),
    units_cost: typeof job.unitsCost === "number" ? job.unitsCost : null,
    proposals: text(job.proposalRange),
    client: text(job.clientProfileId?.displayName),
    client_verified: Boolean(job.clientProfileId?.kycVerified),
    posted: text(job.openedAt),
    excerpt: truncate(htmlToText(String(job.description ?? "")), 300),
  };
}

export interface JobDetail extends Omit<JobCard, "excerpt"> {
  description: string;
  screening_questions: string[];
  hires_wanted: number | null;
  direct_hire: boolean;
  client_details: {
    rating: number | null;
    reviews: number | null;
    total_spent: number | null;
    payment_verified: boolean;
    hire_rate: number | null;
    jobs_posted: number | null;
  };
  activity: { interviewing: number | null; hires: number | null; invites_sent: number | null };
  can_apply: boolean;
  cannot_apply_reason: string | null;
}

export function mapJobDetail(payload: any): JobDetail {
  const job = payload?.job ?? {};
  const { excerpt: _excerpt, ...card } = mapJobCard(job);
  const client = job.clientProfileId ?? {};
  const questions = Array.isArray(job.screeningQuestions)
    ? job.screeningQuestions.map((item: any) => (typeof item === "string" ? item : String(item?.question ?? item?.text ?? ""))).filter(Boolean)
    : [];
  let reason: string | null = null;
  if (job.status && job.status !== "open") reason = `The job is ${job.status}.`;
  else if (job.isDirectHire) reason = "This is a direct hire: only the invited freelancer can reply.";
  return {
    ...card,
    description: truncate(htmlToText(String(job.description ?? "")), LIMITS.maxDescriptionChars),
    screening_questions: questions,
    hires_wanted: typeof job.hiresWanted === "number" ? job.hiresWanted : null,
    direct_hire: Boolean(job.isDirectHire),
    client_details: {
      rating: typeof client.rating === "number" ? client.rating : null,
      reviews: typeof client.reviewCount === "number" ? client.reviewCount : null,
      total_spent: typeof client.totalSpent === "number" ? client.totalSpent : null,
      payment_verified: Boolean(client.paymentMethodVerified),
      hire_rate: typeof client.hireRate === "number" ? client.hireRate : null,
      jobs_posted: typeof payload?.clientStats?.totalJobs === "number" ? payload.clientStats.totalJobs : null,
    },
    activity: {
      interviewing: payload?.activity?.interviewingCount ?? null,
      hires: payload?.activity?.hiresCount ?? null,
      invites_sent: payload?.activity?.invitesSent ?? null,
    },
    can_apply: reason === null,
    cannot_apply_reason: reason,
  };
}

export interface SearchArgs {
  search?: string;
  category?: string;
  page?: number;
  limit?: number;
}

export function buildJobsQuery(args: SearchArgs): string {
  const params = new URLSearchParams();
  params.set("page", String(Math.max(1, Math.trunc(args.page ?? 1))));
  params.set("limit", String(Math.min(Math.max(1, Math.trunc(args.limit ?? LIMITS.defaultPageSize)), LIMITS.maxPageSize)));
  if (args.search?.trim()) params.set("search", args.search.trim());
  if (args.category?.trim()) params.set("category", args.category.trim());
  return params.toString();
}

export function mapAccount(payload: any): Record<string, unknown> {
  const user = payload?.user ?? {};
  return {
    logged_in: Boolean(user._id ?? user.id),
    user_id: user._id ?? user.id ?? null,
    name: [user.firstName, user.lastName].filter(Boolean).join(" ") || text(user.displayName) || null,
    email: text(user.email),
    role: text(user.role) ?? text(user.activeRole),
    verified: user.isVerified ?? user.emailVerified ?? null,
    units_balance: user.unitsBalance ?? user.units ?? null,
  };
}

export interface ApplicationEntry {
  id: string;
  status: string | null;
  job_title: string | null;
  job_slug: string | null;
  job_id: string | null;
  rate: string | null;
  submitted: string | null;
  viewed_at: string | null;
  units_spent: number | null;
  /** Is the job itself still open? ("open", "closed", ...) */
  job_status: string | null;
}

/**
 * The API has no single status field on a proposal. Say what the flags show, strongest signal first,
 * so "status: null" never hides that the client viewed it, shortlisted you or sent an offer.
 */
export function proposalStatus(item: any): string {
  const explicit = text(item?.status);
  if (explicit) return explicit;
  if (item?.withdrawn || (item?.withdrawalStatus && item.withdrawalStatus !== "active")) return "withdrawn";
  if (item?.contractBuyerSigned && item?.contractSellerSigned) return "contract signed";
  if (item?.offerState?.hasPendingOffer) return "offer pending";
  if (item?.offerState?.lastOfferDeclined) return "offer declined";
  if (item?.shortlisted) return "shortlisted";
  if (item?.archived) return "archived by client";
  if (item?.viewedByClientAt) return "viewed by client";
  return "sent, not viewed yet";
}

export function mapApplications(payload: any): { total: number; applications: ApplicationEntry[] } {
  const list: any[] = Array.isArray(payload?.applications) ? payload.applications : [];
  return {
    total: Number(payload?.pagination?.total ?? list.length),
    applications: list.map((item) => {
      const job = item.jobId && typeof item.jobId === "object" ? item.jobId : item.job ?? {};
      const rate = item.proposedRate;
      return {
        id: String(item._id ?? ""),
        status: proposalStatus(item),
        viewed_at: text(item.viewedByClientAt),
        units_spent: Number.isFinite(Number(item.unitsSpent)) ? Number(item.unitsSpent) : null,
        job_status: text(job.status),
        job_title: text(job.title ?? item.jobTitle),
        job_slug: text(job.slug ?? item.jobSlug),
        job_id: text(typeof item.jobId === "string" ? item.jobId : job._id ?? item.jobId?._id),
        rate: rate && typeof rate === "object" ? `${rate.amount} ${rate.currency ?? ""}${rate.type === "hourly" ? "/h" : ""}`.trim() : null,
        submitted: text(item.createdAt ?? item.submittedAt),
      };
    }),
  };
}

export interface ApplyPayload {
  jobId: string;
  coverLetter: string;
  proposedRate: { type: "hourly" | "fixed"; amount: number; currency: string };
  estimatedDuration: string;
  bidAmount: number;
  attachments: unknown[];
  screeningAnswers?: string[];
}

/** The site's duration enum for estimatedDuration (API rejects raw day counts). */
export function durationEnum(days: number): "less_than_one_month" | "one_to_three_months" | "three_to_six_months" | "more_than_six_months" {
  const d = Math.max(1, Math.trunc(days));
  if (d <= 30) return "less_than_one_month";
  if (d <= 90) return "one_to_three_months";
  if (d <= 180) return "three_to_six_months";
  return "more_than_six_months";
}

/** The exact body the site's own apply page sends to POST /api/applications. */
export function buildApplyPayload(args: {
  jobId: string;
  budgetType: string | null;
  coverLetter: string;
  rate: number;
  currency: string;
  deliveryDays: number;
  screeningAnswers?: string[];
}): ApplyPayload {
  return {
    jobId: args.jobId,
    coverLetter: args.coverLetter.trim(),
    proposedRate: { type: args.budgetType === "hourly" ? "hourly" : "fixed", amount: Number(args.rate), currency: args.currency },
    estimatedDuration: durationEnum(args.deliveryDays),
    bidAmount: 0,
    attachments: [],
    ...(args.screeningAnswers && args.screeningAnswers.length > 0 ? { screeningAnswers: args.screeningAnswers.map((a) => a.trim()) } : {}),
  };
}
