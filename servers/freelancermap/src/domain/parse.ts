import { htmlToText, truncate } from "job-application-core";
import { LIMITS, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

/**
 * freelancermap renders React components from JSON embedded in the page
 * (`<script class="js-react-on-rails-component" data-component-name="X">`).
 * Reading that JSON is far more stable than scraping the rendered HTML.
 */
export function extractComponents(html: string): Record<string, any> {
  const components: Record<string, any> = {};
  const pattern =
    /<script type="application\/json" class="js-react-on-rails-component" data-component-name="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    try {
      components[match[1]] = JSON.parse(match[2]);
    } catch {
      // Ignore a component we cannot parse; the caller checks for the one it needs.
    }
  }
  return components;
}

export function requireComponent(html: string, name: string): any {
  const component = extractComponents(html)[name];
  if (!component) {
    throw new AppError("PARSE_FAILED", `freelancermap page has no "${name}" component. The site layout may have changed.`);
  }
  return component;
}

export interface Account {
  logged_in: boolean;
  user_id: number | null;
  name: string | null;
  city: string | null;
  country: string | null;
  account_type: string | null;
  membership: string | null;
  applications: { remaining: number | null; used_this_month: number | null; monthly_limit: number | null };
}

const MEMBERSHIP: Record<number, string> = { 1: "Basic", 2: "Premium", 3: "Business", 4: "Enterprise" };

export function parseAccount(user: any): Account {
  if (!user || typeof user !== "object" || !user.id) {
    return {
      logged_in: false,
      user_id: null,
      name: null,
      city: null,
      country: null,
      account_type: null,
      membership: null,
      applications: { remaining: null, used_this_month: null, monthly_limit: null },
    };
  }
  const bag = user.metaBag ?? {};
  return {
    logged_in: true,
    user_id: Number(user.id),
    name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    city: user.city ?? null,
    country: user.country?.nameEn ?? null,
    account_type: user.accountType ?? null,
    membership: MEMBERSHIP[Number(user.membership)] ?? null,
    applications: {
      remaining: typeof bag.remainingApplications === "number" ? bag.remainingApplications : null,
      used_this_month: typeof bag.countMonthApplications === "number" ? bag.countMonthApplications : null,
      monthly_limit: typeof bag.maxApplications === "number" ? bag.maxApplications : null,
    },
  };
}

export interface ProfileSummary {
  id: number | null;
  url: string | null;
  title: string | null;
  active: boolean | null;
  availability: unknown;
  hourly_rate: number | null;
  daily_rate: number | null;
  rate_currency: string | null;
  rate_comment: string | null;
  skills_count: number | null;
  completion: number | null;
  about_me: string | null;
  edit_url: string | null;
}

/**
 * The profile payload stores rates in cents (`hourlyRateInCents`,
 * `dailyRateInCents`). Reading `hourlyRate`/`dailyRate` returned null on a
 * profile that had €40/h and €320/day set, which made a complete profile look
 * empty (2026-11-25).
 */
export function parseProfileSummary(profile: any): ProfileSummary | null {
  if (!profile || typeof profile !== "object") return null;
  const payment = profile.paymentInformation ?? {};
  const euros = (cents: unknown): number | null => (typeof cents === "number" ? cents / 100 : null);
  return {
    id: profile.id ?? null,
    url: profile.profileUrl ? `${SITE.origin}${profile.profileUrl}` : null,
    title: profile.title ?? profile.position ?? null,
    active: profile.active ?? null,
    availability: profile.availability ?? null,
    hourly_rate: euros(payment.hourlyRateInCents),
    daily_rate: euros(payment.dailyRateInCents),
    rate_currency: payment.currencyCode ?? null,
    rate_comment: payment.comment ?? null,
    skills_count: typeof profile.skillsCount === "number" ? profile.skillsCount : null,
    completion: typeof profile.completionInPercent === "number" ? profile.completionInPercent : null,
    about_me: profile.aboutMe ? truncate(htmlToText(String(profile.aboutMe)), 400) : null,
    edit_url: profile.id ? `${SITE.origin}/profile/${profile.id}/form` : null,
  };
}

export interface ProjectCard {
  id: number;
  slug: string;
  url: string;
  title: string;
  company: string | null;
  city: string | null;
  country: string | null;
  contract_type: string | null;
  remote_percent: number | null;
  start: string | null;
  duration: string | null;
  posted: string | null;
  end_customer: boolean;
  applied: boolean;
  on_watchlist: boolean;
  excerpt: string;
}

function start(month: unknown, year: unknown, text: unknown): string | null {
  if (typeof text === "string" && text.trim()) return text.trim();
  if (month && year) return `${String(year)}-${String(month).padStart(2, "0")}`;
  return null;
}

export function parseSearch(html: string): {
  total: number;
  page: number;
  cards: ProjectCard[];
  account: Account;
} {
  const search = requireComponent(html, "ProjectSearch");
  const state = search.initialState ?? {};
  const applied = state.meta?.appliedInfo ?? {};
  const memo = state.meta?.projectMemolistInfo ?? {};
  const results: any[] = Array.isArray(search.initialResults) ? search.initialResults : [];
  const cards = results.map((item): ProjectCard => {
    const id = Number(item.id);
    return {
      id,
      slug: String(item.slug ?? ""),
      url: `${SITE.origin}${item.links?.project ?? `/project/${item.slug}`}`,
      title: String(item.title ?? "").trim(),
      company: item.company ?? null,
      city: item.city ?? null,
      country: item.country?.nameEn ?? item.country?.name ?? null,
      contract_type: item.projectContractType?.type ?? null,
      remote_percent:
        typeof item.projectContractType?.remoteInPercent === "number" ? item.projectContractType.remoteInPercent : null,
      start: start(item.beginningMonth, item.beginningYear, item.beginningText),
      duration: item.durationText || (item.duration ? `${item.duration} months` : null),
      posted: item.created ?? null,
      end_customer: Boolean(item.endcustomer),
      applied: Boolean(applied[id]?.hasApplied),
      on_watchlist: Boolean(memo[id]?.isOnMemoList),
      excerpt: truncate(htmlToText(String(item.description ?? "")), 400),
    };
  });
  return {
    total: Number(state.result?.count ?? cards.length),
    page: Number(search.currentPage ?? 1),
    cards,
    account: parseAccount(search.app?.user),
  };
}

export interface CustomQuestion {
  /** Form field name the partner expects, e.g. `f10012`. */
  field: string;
  label: string;
  type: string;
  required: boolean;
  /** Label -> submitted value, for combobox/radio fields. */
  choices: Array<{ label: string; value: string | number }>;
  /** What the site pre-filled, when anything. */
  answer: string | null;
}

/**
 * Posters imported from a partner network (jobg8) use their own application
 * form: CV upload plus a handful of questions (work permit, availability,
 * salary expectation). Keep it readable — an agent has to show these to the
 * human — instead of returning the raw nested payload.
 */
export function parseCustomForm(value: unknown): CustomQuestion[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry: any): CustomQuestion => {
    const options = entry?.options ?? {};
    const rawChoices = options.choices;
    const choices = rawChoices && typeof rawChoices === "object" && !Array.isArray(rawChoices)
      ? Object.entries(rawChoices as Record<string, unknown>).map(([label, choice]) => ({
          label,
          value: typeof choice === "number" ? choice : String(choice ?? ""),
        }))
      : [];
    return {
      field: String(entry?.fieldName ?? ""),
      label: String(options.label ?? entry?.fieldName ?? "").trim(),
      type: String(entry?.fieldType ?? "").toLowerCase(),
      required: Boolean(options.required),
      choices,
      answer: options.data === null || options.data === undefined ? null : String(options.data),
    };
  });
}

export interface ProjectDetail extends Omit<ProjectCard, "excerpt" | "on_watchlist"> {
  description: string;
  skills: string[];
  industry: string | null;
  workload_percent: number | null;
  extension_possible: boolean;
  expires: string | null;
  active: boolean;
  applications_paused: boolean;
  contact: { name: string | null; company_url: string | null; company_verified: boolean };
  /** Extra questions the poster requires; empty for most projects. */
  custom_form: CustomQuestion[];
  /** Import partner id when the project comes from another network (jobg8, ...). */
  imported_from: number | null;
  requires_data_privacy_consent: boolean;
  watchlist_entry_id: number | null;
  can_apply: boolean;
  cannot_apply_reason: string | null;
}

export function parseProject(html: string): { project: ProjectDetail; account: Account; profiles: Array<{ id: number; title: string | null; active: boolean }> } {
  const show = requireComponent(html, "ProjectShow");
  const item = show.project ?? {};
  const meta = show.meta ?? {};
  const account = parseAccount(show.loggedInUser);
  const profiles = (Array.isArray(show.profiles) ? show.profiles : []).map((profile: any) => ({
    id: Number(profile.id),
    title: profile.title ?? profile.position ?? null,
    active: profile.active !== false,
  }));
  const applied = Boolean(meta.appliedInfo?.hasApplied);
  const active = item.active !== false && !item.disabled && !item.isArchived;

  let reason: string | null = null;
  if (!account.logged_in) reason = "Not signed in.";
  else if (applied) reason = "Already applied.";
  else if (!active) reason = "Project is closed or archived.";
  else if (item.applicationsPaused) reason = "The poster paused applications.";
  else if (meta.isBlacklisted || meta.isBlacklistedByProvider) reason = "Blocked by or for this poster.";
  else if (meta.isOwnProject) reason = "This is your own project.";
  else if (profiles.filter((profile: { active: boolean }) => profile.active).length === 0) reason = "No active profile to apply with.";
  else if (Array.isArray(item.customForm) && item.customForm.length > 0) {
    reason = "Partner application form with extra questions: apply in the browser.";
  }
  else if (account.applications.remaining === 0) reason = "Monthly application quota is used up.";

  return {
    account,
    profiles,
    project: {
      id: Number(item.id),
      slug: String(item.slug ?? ""),
      url: item.projectUrl ?? `${SITE.origin}/project/${item.slug}`,
      title: String(item.title ?? "").trim(),
      company: item.company ?? null,
      city: item.city ?? null,
      country: item.country?.nameEn ?? null,
      contract_type: item.contractType?.contractType ?? null,
      remote_percent: typeof item.contractType?.remoteInPercent === "number" ? item.contractType.remoteInPercent : null,
      start: start(item.startMonth, item.startYear, item.startText),
      duration: item.durationText || (item.durationInMonths ? `${item.durationInMonths} months` : null),
      posted: item.created ?? null,
      end_customer: Boolean(item.isEndcustomerProject),
      applied,
      description: truncate(htmlToText(String(item.displayDescription ?? item.description ?? "")), LIMITS.maxDescriptionChars),
      skills: (item.skills?.enabled ?? []).map((skill: any) => skill.localizedName ?? skill.nameEn).filter(Boolean),
      industry: item.industry?.nameEn ?? null,
      workload_percent: typeof item.workload === "number" && item.workload > 0 ? item.workload : null,
      extension_possible: Boolean(item.extensionPossible),
      expires: item.expires ?? null,
      active,
      applications_paused: Boolean(item.applicationsPaused),
      contact: {
        name: [item.firstName, item.lastName].filter(Boolean).join(" ") || null,
        company_url: item.companyUrl ? `${SITE.origin}${item.companyUrl}` : null,
        company_verified: Boolean(item.companyVerified),
      },
      custom_form: parseCustomForm(item.customForm),
      imported_from: typeof item.importer === "number" ? item.importer : null,
      requires_data_privacy_consent: Boolean(meta.hasDataPrivacyOption),
      watchlist_entry_id: meta.memolistEntry?.id ?? null,
      can_apply: reason === null,
      cannot_apply_reason: reason,
    },
  };
}

export interface Conversation {
  id: number;
  title: string | null;
  type: string | null;
  with: { name: string | null; company: string | null; email: string | null; phone: string | null };
  project: { id: number; title: string | null } | null;
  last_activity: string | null;
  unread: boolean;
  replied: boolean;
  messages: Array<{ from: "me" | "them"; at: string | null; text: string; attachments: number }>;
}

export function parseConversations(payload: any, withMessages: boolean): Conversation[] {
  const items: any[] = Array.isArray(payload?.items) ? payload.items : [];
  return items.map((item): Conversation => {
    const contact = item.contact?.contactInformation ?? {};
    const messages: any[] = Array.isArray(item.items) ? item.items : [];
    return {
      id: Number(item.id),
      title: item.title ?? null,
      type: item.conversationType ?? null,
      with: {
        name: contact.fullName ?? null,
        company: contact.company ?? null,
        email: contact.email ?? null,
        phone: contact.phoneNumber ?? null,
      },
      project: item.presentedProject ? { id: Number(item.presentedProject.id), title: item.presentedProject.title ?? null } : null,
      last_activity: item.sortDate?.dateTime ?? item.created?.dateTime ?? null,
      unread: item.hasRead === false,
      replied: Boolean(item.replied),
      messages: withMessages
        ? messages.map((message) => ({
            // "sender" is the other party: the participant who sent the message to this account.
            from: message.participantSide === "sender" ? ("them" as const) : ("me" as const),
            at: message.created?.dateTime ?? null,
            text: truncate(htmlToText(String(message.content ?? "")), 6000),
            attachments: Array.isArray(message.attachments) ? message.attachments.length : 0,
          }))
        : [],
    };
  });
}
