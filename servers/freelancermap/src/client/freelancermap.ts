import {
  appendApplicationRow,
  findReceiptsForJob,
  htmlToText,
  nowIso,
  truncate,
  writeReceipt,
} from "job-application-core";
import {
  CONTRACT_TYPES,
  LIMITS,
  PATHS,
  PORTAL,
  RECEIPT_DIR,
  REMOTE,
  SITE,
  SORT,
  TRACKER_FILE,
} from "../config.js";
import {
  parseAccount,
  parseConversations,
  parseProfileSummary,
  parseProject,
  parseSearch,
  requireComponent,
  type Account,
  type Conversation,
  type ProfileSummary,
  type ProjectCard,
  type ProjectDetail,
} from "../domain/parse.js";
import { AppError } from "../util/errors.js";
import { getHtml, getJson, request } from "./http.js";

export interface SearchArgs {
  query?: string;
  remote?: keyof typeof REMOTE;
  contract_type?: (typeof CONTRACT_TYPES)[number];
  country_ids?: number[];
  sort?: keyof typeof SORT;
  hide_applied?: boolean;
  page?: number;
}

export function buildSearchUrl(args: SearchArgs): string {
  const params = new URLSearchParams();
  if (args.query?.trim()) params.set("query", args.query.trim());
  if (args.remote) params.append("remoteInPercent[0]", REMOTE[args.remote]);
  if (args.contract_type) params.append("projectContractTypes[0]", args.contract_type);
  (args.country_ids ?? []).forEach((id, index) => params.append(`countries[${index}]`, String(id)));
  if (args.hide_applied) params.set("hideAppliedProjects", "true");
  params.set("sort", SORT[args.sort ?? "newest"]);
  const page = Math.min(Math.max(1, Math.trunc(args.page ?? 1)), LIMITS.maxPage);
  if (page > 1) params.set("pagenr", String(page));
  return `${PATHS.search}?${params.toString()}`;
}

export async function searchProjects(args: SearchArgs): Promise<{
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  cards: ProjectCard[];
}> {
  const result = parseSearch(await getHtml(buildSearchUrl(args)));
  return {
    total: result.total,
    page: result.page,
    page_size: LIMITS.pageSize,
    has_more: result.page * LIMITS.pageSize < result.total,
    cards: result.cards,
  };
}

/** Accept a slug, a /project/<slug> path or a full project URL. */
export function projectSlug(ref: string): string {
  const value = ref.trim();
  const match = /\/project\/([^/?#]+)/.exec(value);
  const slug = match ? match[1] : value;
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(slug)) {
    throw new AppError(
      "INVALID_INPUT",
      `"${ref}" is not a project slug or URL. Use the slug or url returned by search_projects (numeric ids are not addressable on this site).`,
    );
  }
  return slug;
}

export async function getProject(ref: string): Promise<ReturnType<typeof parseProject>> {
  return parseProject(await getHtml(PATHS.project(projectSlug(ref))));
}

export async function getAccount(): Promise<
  Account & { unread_messages: number | null; profile: ProfileSummary | null }
> {
  const dashboard = requireComponent(await getHtml(PATHS.dashboard), "Dashboard");
  const account = parseAccount(dashboard.loggedInUser);
  if (!account.logged_in) {
    throw new AppError("SESSION_EXPIRED", "freelancermap session is not signed in. Sign in and re-export the cookies.");
  }
  const profile = dashboard.profile ?? null;
  let unread: number | null = null;
  try {
    const counts = await getJson<Record<string, unknown>>(PATHS.apiUnread);
    const total = Object.values(counts).filter((value): value is number => typeof value === "number");
    unread = total.length > 0 ? total.reduce((sum, value) => sum + value, 0) : null;
  } catch {
    unread = null;
  }
  return {
    ...account,
    unread_messages: unread,
    profile: parseProfileSummary(profile),
  };
}

export async function listWatchlist(): Promise<{ total: number; projects: Array<Record<string, unknown>> }> {
  const component = requireComponent(await getHtml(PATHS.watchlist), "ProjectMemoListShow");
  const entries: any[] = component.initialQuery?.items ?? component.initialQuery?.["hydra:member"] ?? component.initialQuery ?? [];
  const list = Array.isArray(entries) ? entries : [];
  return {
    total: list.length,
    projects: list.map((entry) => ({
      entry_id: entry.id ?? null,
      status: entry.status ?? entry.state ?? null,
      note: entry.note ?? null,
      project_id: entry.project?.id ?? null,
      title: entry.project?.title ?? null,
      company: entry.project?.company ?? null,
      url: entry.project?.slug ? `${SITE.origin}/project/${entry.project.slug}` : null,
    })),
  };
}

export async function saveProject(ref: string, note?: string): Promise<{ saved: boolean; already: boolean; project: { id: number; title: string } }> {
  const { project } = await getProject(ref);
  if (project.watchlist_entry_id) {
    return { saved: true, already: true, project: { id: project.id, title: project.title } };
  }
  const result = await request(PATHS.apiWatchlist, {
    method: "POST",
    accept: "json",
    body: { project: `/api/projects/${project.id}`, status: "gemerkt", ...(note ? { note } : {}) },
  });
  if (result.status >= 400) {
    throw new AppError("FORM_REJECTED", `freelancermap refused the watchlist entry (HTTP ${result.status}).`, {
      response: truncate(result.text, 300),
    });
  }
  return { saved: true, already: false, project: { id: project.id, title: project.title } };
}

export async function listConversations(args: { unread_only?: boolean; with_messages?: boolean; limit?: number }): Promise<{
  total: number;
  conversations: Conversation[];
}> {
  const payload = await getJson<unknown>(PATHS.apiConversations);
  let conversations = parseConversations(payload, args.with_messages === true);
  if (args.unread_only) conversations = conversations.filter((conversation) => conversation.unread);
  const limit = Math.min(Math.max(1, args.limit ?? 20), LIMITS.maxConversations);
  return { total: conversations.length, conversations: conversations.slice(0, limit) };
}

export async function getConversation(id: number): Promise<Conversation> {
  const payload = await getJson<unknown>(PATHS.apiConversations);
  const found = parseConversations(payload, true).find((conversation) => conversation.id === id);
  if (!found) throw new AppError("NOT_FOUND", `No conversation with id ${id}.`);
  return found;
}

export async function replyToConversation(args: { id: number; message: string; dry_run?: boolean }): Promise<Record<string, unknown>> {
  const message = args.message.trim();
  if (message.length < 2) throw new AppError("INVALID_INPUT", "The reply is empty.");
  const conversation = await getConversation(args.id);
  if (conversation.id <= 0) {
    throw new AppError("UNSUPPORTED", "System messages (welcome, notifications) cannot be replied to.");
  }
  if (args.dry_run !== false) {
    return {
      status: "dry_run",
      would_send_to: conversation.with,
      conversation: { id: conversation.id, title: conversation.title },
      message,
      note: "Nothing was sent. Call again with dry_run: false after the human approved this exact text.",
    };
  }
  const form = new FormData();
  form.append("message", message);
  const result = await request(PATHS.apiReply(args.id), { method: "POST", accept: "json", body: form });
  if (result.status >= 400) {
    throw new AppError("FORM_REJECTED", `freelancermap refused the reply (HTTP ${result.status}).`, {
      response: truncate(result.text, 300),
    });
  }
  return { status: "sent", conversation: { id: conversation.id, title: conversation.title }, sent_at: nowIso() };
}

export interface ApplyArgs {
  project: string;
  cover_letter: string;
  profile_id?: number;
  share_email?: boolean;
  share_phone?: boolean;
  accept_data_privacy?: boolean;
  dry_run?: boolean;
}

function assertCanApply(project: ProjectDetail): void {
  if (project.applied) throw new AppError("ALREADY_APPLIED", `Already applied to "${project.title}".`);
  if (!project.active) throw new AppError("JOB_CLOSED", `"${project.title}" is closed or archived.`);
  if (!project.can_apply) {
    throw new AppError("APPLICATION_REJECTED", project.cannot_apply_reason ?? "This project cannot be applied to.");
  }
}

/**
 * Apply to a project. Dry run by default: it validates everything and returns
 * the exact payload. A real submission is confirmed by re-reading the project
 * page, and a receipt is written only when the site shows the application.
 */
export async function applyToProject(args: ApplyArgs): Promise<Record<string, unknown>> {
  const letter = args.cover_letter.trim();
  if (letter.length < LIMITS.minCoverLetterChars) {
    throw new AppError("INVALID_INPUT", `The cover letter is too short (minimum ${LIMITS.minCoverLetterChars} characters).`);
  }
  if (letter.length > LIMITS.maxCoverLetterChars) {
    throw new AppError("INVALID_INPUT", `The cover letter is too long (maximum ${LIMITS.maxCoverLetterChars} characters).`);
  }
  const { project, account, profiles } = await getProject(args.project);
  const earlier = findReceiptsForJob({ dir: RECEIPT_DIR, portal: PORTAL, jobId: project.id, jobUrl: project.url });
  if (earlier.length > 0) {
    throw new AppError("ALREADY_APPLIED", `A receipt already exists for "${project.title}".`, { receipt: earlier[0]._file });
  }
  // Duplicates and closed projects come first, so an already applied project
  // keeps reporting ALREADY_APPLIED rather than the partner-form message.
  if (project.applied) throw new AppError("ALREADY_APPLIED", `Already applied to "${project.title}".`);
  if (!project.active) throw new AppError("JOB_CLOSED", `"${project.title}" is closed or archived.`);
  if (project.custom_form.length > 0) {
    const labels = project.custom_form.map((question) => question.label).filter(Boolean);
    throw new AppError(
      "UNSUPPORTED",
      `This poster uses a partner application form with ${project.custom_form.length} extra question(s)` +
        `${labels.length ? ` (${labels.join(" | ")})` : ""}. This server does not submit partner forms: ` +
        "open the project in the browser, answer them there, and record the application with the hub's record_application tool.",
      { url: project.url, questions: project.custom_form, imported_from: project.imported_from },
    );
  }
  assertCanApply(project);
  if (project.requires_data_privacy_consent && !args.accept_data_privacy) {
    throw new AppError(
      "MISSING_ANSWERS",
      "This poster requires consent to their data-privacy terms. Ask the human, then pass accept_data_privacy: true.",
      { url: project.url },
    );
  }
  const active = profiles.filter((profile) => profile.active);
  const profile = args.profile_id ? active.find((item) => item.id === args.profile_id) : active[0];
  if (!profile) throw new AppError("INVALID_INPUT", "No matching active profile to apply with.", { profiles });

  const fields: Record<string, string> = {
    user: `/api/users/${account.user_id}`,
    project: `/api/projects/${project.id}`,
    body: letter,
    sendEmail: String(args.share_email !== false),
    sendPhone: String(args.share_phone !== false),
    profile: String(profile.id),
    ...(project.requires_data_privacy_consent ? { dataPrivacyAccepted: "true" } : {}),
  };
  const summary = {
    project: { id: project.id, title: project.title, company: project.company, url: project.url },
    profile,
    quota: account.applications,
    fields: { ...fields, body: `${letter.length} characters` },
  };
  if (args.dry_run !== false) {
    return {
      status: "dry_run",
      ...summary,
      cover_letter: letter,
      note: "Nothing was sent. Call again with dry_run: false after the human approved this exact letter. Applying uses one of the monthly applications.",
    };
  }

  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const response = await request(PATHS.apiApply, { method: "POST", accept: "json", body: form });

  // The response alone is not proof: the project page must now show the application.
  const after = await getProject(project.slug);
  if (!after.project.applied) {
    throw new AppError(
      "APPLICATION_REJECTED",
      `freelancermap did not register the application (HTTP ${response.status}). Nothing was recorded.`,
      { response: truncate(response.text, 500), url: project.url },
    );
  }
  const submittedAt = nowIso();
  const receipt = writeReceipt({
    dir: RECEIPT_DIR,
    portal: PORTAL,
    site: SITE.origin,
    job: { id: project.id, key: project.slug, title: project.title, company: project.company, location: project.city, url: project.url },
    application: {
      status: "submitted",
      submitted_at: submittedAt,
      verified_via: project.url,
      profile_id: profile.id,
      share_email: fields.sendEmail === "true",
      share_phone: fields.sendPhone === "true",
      cover_letter: letter,
    },
    textLines: [`Submitted: ${submittedAt}`, `Profile: ${profile.id}`, "", "Cover letter:", letter],
  });
  const tracker = appendApplicationRow({
    trackerPath: TRACKER_FILE,
    portal: "freelancermap",
    company: project.company ?? "",
    title: project.title,
    jobId: project.id,
    status: "submitted",
    receiptPath: receipt.json,
    appliedAt: submittedAt,
    url: project.url,
  });
  return {
    status: "submitted",
    ...summary,
    remaining_applications: after.account.applications.remaining,
    receipt: { json: receipt.json, text: receipt.text },
    tracker: { appended: tracker.appended, ...(tracker.reason ? { reason: tracker.reason } : {}) },
  };
}
