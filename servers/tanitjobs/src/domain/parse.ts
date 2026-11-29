import * as cheerio from "cheerio";
import { SITE } from "../config.js";
import { AppError } from "../util/errors.js";

export interface JobCard {
  id: number;
  title: string;
  url: string;
  company: string | null;
  company_url: string | null;
  location: string | null;
  contract: string | null;
  summary: string;
  date: string | null;
  featured: boolean;
  logo: string | null;
}

export interface SearchPage {
  total: number;
  searchId: string | null;
  page: number;
  cards: JobCard[];
  has_next: boolean;
}

export interface JobDetail {
  id: number;
  title: string;
  url: string;
  company: string | null;
  company_url: string | null;
  company_logo: string | null;
  location: string | null;
  date_posted: string | null;
  valid_through: string | null;
  employment_type: string[];
  occupational_category: string | null;
  description_text: string;
  description_html: string;
  expired: boolean;
  applied: boolean;
  saved: boolean;
  views: number | null;
  applicants: number | null;
  apply_url: string;
}

export interface ResumeOption {
  id: number;
  label: string;
  selected: boolean;
}

export interface ApplyQuestion {
  name: string;
  label: string;
  required: boolean;
}

export interface ApplyForm {
  listing_id: number;
  action: string;
  method: string;
  name: string;
  email: string;
  phone: string;
  comments: string;
  resumes: ResumeOption[];
  questions: ApplyQuestion[];
  file_field: string | null;
  form_token: string | null;
  error: string | null;
  success: string | null;
}

export interface ApplicationRecord {
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  applied_at: string | null;
  candidates: number | null;
  posts: number | null;
  status: string | null;
  data_status: string | null;
  expired: boolean;
}

export interface ApplicationsPage {
  total: number;
  applications: ApplicationRecord[];
}

export interface Profile {
  name: string | null;
  email: string | null;
  birth: string | null;
  governorate: string | null;
  application_count: number | null;
  resume_id: number | null;
  resume_url: string | null;
  tanit_resume_url: string | null;
  form_token: string | null;
}

export interface SavedJobsPage {
  total: number;
  jobs: JobCard[];
}

function clean(text: string | undefined | null): string {
  return (text ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function absolute(url: string | undefined, base: string = SITE.origin): string | null {
  if (!url) return null;
  try {
    return new URL(url, base).toString();
  } catch {
    return null;
  }
}

export function htmlToText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  return clean($.root().text());
}

function parseJsonLd($: cheerio.CheerioAPI): Record<string, unknown> | null {
  const scripts = $('script[type="application/ld+json"]')
    .map((_, element) => $(element).text())
    .get();
  for (const raw of scripts) {
    try {
      const data = JSON.parse(raw) as unknown;
      const candidates = Array.isArray(data) ? data : [data];
      for (const candidate of candidates) {
        if (!candidate || typeof candidate !== "object") continue;
        const record = candidate as Record<string, unknown>;
        const type = record["@type"];
        if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) {
          return record;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return null;
}

function numberFromText(text: string, pattern: RegExp): number | null {
  const match = pattern.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function jobIdFromUrl(url: string): number | null {
  const match = /\/job\/(\d+)(?:\/|$)/.exec(url);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}

export function parseSearchPage(html: string, finalUrl: string): SearchPage {
  const $ = cheerio.load(html);
  const countText = clean($(".sj-results-count").text());
  const total = numberFromText(countText, /(\d[\d\s]*)\s+offres/i) ?? 0;
  const searchId = $('input[name="searchId"]').attr("value") ?? null;
  const activePage = Number(clean($(".sj-page-btn.active").first().text())) || 1;
  const pageFromUrl = Number(new URL(finalUrl).searchParams.get("page")) || 1;
  const page = activePage || pageFromUrl;

  const cards: JobCard[] = [];
  const seen = new Set<number>();
  $(".sj-job-card").each((_, element) => {
    const card = $(element);
    const id = Number(card.attr("id"));
    if (!Number.isFinite(id) || seen.has(id)) return;
    const titleLink = card.find(".sj-card-title a").first();
    const companyLink = card.find(".sj-card-company a").first();
    const url = absolute(titleLink.attr("href"), finalUrl);
    if (!url) return;
    const companyText = clean(companyLink.text()) || null;
    const location =
      clean(card.find(".sj-card-tags .sj-loc").first().text()) ||
      clean(card.find(".sj-card-company").text()).replace(companyText ?? "", "").replace(/^[·\s-]+/, "").trim() ||
      null;
    const contract = clean(card.find(".sj-card-tag.sj-type").first().text()) || null;
    seen.add(id);
    cards.push({
      id,
      title: clean(titleLink.text()),
      url,
      company: companyText,
      company_url: absolute(companyLink.attr("href"), finalUrl),
      location,
      contract,
      summary: clean(card.find(".sj-card-desc").text()),
      date: clean(card.find(".sj-card-date").text()) || null,
      featured: card.hasClass("sj-featured") || card.find(".sj-badge-new").length > 0,
      logo: absolute(card.find(".sj-card-logo img").attr("src"), finalUrl),
    });
  });

  const hasNext = $(".sj-pagination a.sj-arrow").length > 0 || $(".sj-pagination a").filter((_, a) => clean($(a).text()) === "→").length > 0;
  return { total, searchId, page, cards, has_next: hasNext };
}

export function parseJobPage(html: string, finalUrl: string): JobDetail {
  const $ = cheerio.load(html);
  const data = parseJsonLd($);
  const url = finalUrl;
  const id = jobIdFromUrl(url) ?? Number($(".tj-btn-sauver").attr("data-listing") ?? 0);
  if (!id) throw new AppError("PARSE_FAILED", "Could not determine TanitJobs job ID.");

  const title = clean(String(data?.title ?? $("h1").first().text()));
  const company = clean(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.name ?? "")) || null;
  const companyUrl = absolute(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.sameAs ?? ""), url);
  const companyLogo = absolute(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.logo ?? ""), url);
  const address = ((data?.jobLocation as Record<string, unknown> | undefined)?.address ?? {}) as Record<string, unknown>;
  const locationParts = [
    String(address.addressLocality ?? "").trim(),
    String(address.addressRegion ?? "").trim(),
    String(address.addressCountry && typeof address.addressCountry === "object"
      ? (address.addressCountry as Record<string, unknown>).name ?? ""
      : address.addressCountry ?? "").trim(),
  ].filter(Boolean);
  const location = locationParts.length ? locationParts.join(", ") : null;
  const descriptionHtml = String(data?.description ?? "");
  const descriptionText = htmlToText(descriptionHtml);
  const employmentTypeRaw = data?.employmentType;
  const employmentType = Array.isArray(employmentTypeRaw)
    ? employmentTypeRaw.map(String)
    : employmentTypeRaw
      ? [String(employmentTypeRaw)]
      : [];

  const applyButton = $(".btn-apply").first();
  const applyUrl = absolute(applyButton.attr("data-href"), url) ?? `${SITE.origin}/apply-now/?listing_id=${id}&ajaxRelocate=1`;
  const detailText = clean($(".detail-offre").text());
  const views = numberFromText(detailText, /(\d+)\s*Vues/i);
  const applicants = numberFromText(detailText, /(\d+)\s*candidats/i);

  return {
    id,
    title,
    url,
    company,
    company_url: companyUrl,
    company_logo: companyLogo,
    location,
    date_posted: data?.datePosted ? String(data.datePosted) : null,
    valid_through: data?.validThrough ? String(data.validThrough) : null,
    employment_type: employmentType,
    occupational_category: data?.occupationalCategory ? clean(String(data.occupationalCategory)) : null,
    description_text: descriptionText,
    description_html: descriptionHtml,
    expired: $(".tj-expiree").length > 0,
    applied: $("[data-applied='applied']").length > 0,
    saved: $(".tj-btn-sauver.est-sauvee").length > 0,
    views,
    applicants,
    apply_url: applyUrl,
  };
}

export function parseApplyForm(html: string, finalUrl: string): ApplyForm {
  const $ = cheerio.load(html);
  const form = $("#apply-form").first();
  if (!form.length) {
    // The site replaces the form with an alert when the account already applied
    // ("Vous avez déjà postulé à ce poste"). That is a duplicate, not a rejection.
    const alertText = clean($(".alert").first().text());
    const message = alertText || "TanitJobs did not return an application form.";
    throw new AppError(/d[ée]j[àa]\s+postul/i.test(message) ? "ALREADY_APPLIED" : "APPLICATION_REJECTED", message);
  }
  const action = absolute(form.attr("action"), finalUrl) ?? `${SITE.origin}/apply-now/`;
  const method = (form.attr("method") ?? "POST").toUpperCase();
  const listingId = Number(form.find('input[name="listing_id"]').attr("value") ?? 0);
  const resumes: ResumeOption[] = [];
  form.find('select[name="id_resume"] option').each((_, option) => {
    const value = Number($(option).attr("value"));
    if (!Number.isFinite(value) || value <= 0) return;
    resumes.push({
      id: value,
      label: clean($(option).text()),
      selected: $(option).attr("selected") !== undefined,
    });
  });
  const error = clean($(".alert-danger, .error, .form-error").first().text()) || null;
  const success = clean($(".alert-success").first().text()) || null;
  const questions: ApplyQuestion[] = [];
  form.find('[name^="answer["]').each((_, element) => {
    const field = $(element);
    const name = field.attr("name");
    if (!name) return;
    const container = field.closest(".aq-item");
    const label = clean(container.text()).replace(/\s*\*\s*$/, "") || name;
    questions.push({
      name,
      label,
      required: field.attr("required") !== undefined,
    });
  });

  return {
    listing_id: listingId,
    action,
    method,
    name: clean(form.find('input[name="name"]').attr("value")),
    email: clean(form.find('input[name="email"]').attr("value")),
    phone: clean(form.find('input[name="phone"]').attr("value")),
    comments: clean(form.find('textarea[name="comments"]').text()),
    resumes,
    questions,
    file_field: form.find('input[type="file"]').attr("name") ?? null,
    form_token: form.find('input[name="form_token"]').attr("value") ?? null,
    error,
    success,
  };
}

export function parseApplicationsPage(html: string): ApplicationsPage {
  const $ = cheerio.load(html);
  const applications: ApplicationRecord[] = [];
  $(".cc-app-card").each((_, element) => {
    const card = $(element);
    const titleLink = card.find(".cc-app-title a").first();
    const meta = clean(card.find(".cc-app-meta").text());
    const appliedMatch = /Postul[ée]\s+le\s+([0-9/]+)/i.exec(meta);
    const title = clean(titleLink.text());
    const url = absolute(titleLink.attr("href"));
    if (!title || !url) return;
    const companyText = clean(card.find(".cc-app-company").text());
    applications.push({
      title,
      url,
      company: companyText.split("·")[0]?.trim() || null,
      location: companyText.split("·")[1]?.trim() || null,
      applied_at: appliedMatch?.[1] ?? null,
      candidates: numberFromText(meta, /(\d+)\s*candidats/i),
      posts: numberFromText(meta, /(\d+)\s*poste/i),
      status: clean(card.find(".cc-app-status").text()) || null,
      data_status: card.attr("data-status") ?? null,
      expired: /Offre expirée/i.test(card.text()),
    });
  });
  const total = numberFromText(clean($(".cc-apps-list").parent().text()), /(\d+)\s*candidatures/i) ?? applications.length;
  return { total, applications };
}

export function parseProfilePage(html: string): Profile {
  const $ = cheerio.load(html);
  const name = clean($('input[name="FullName"]').attr("value")) || null;
  const email =
    clean($('input[name="email"]').attr("value")) ||
    clean($('input[type="email"]').attr("value")) ||
    null;
  const birth = clean($('input[name="birth"]').attr("value")) || null;
  const governorate =
    clean($('select[name="Gouvernorat"] option:selected').text()) ||
    clean($('select[name="Gouvernorat"]').attr("data-selected")) ||
    null;
  const formToken = $('input[name="form_token"]').attr("value") ?? null;
  const bodyText = clean($("body").text());
  const applicationCount = numberFromText(bodyText, /(\d+)\s*Candidatures?/i);
  const resumeMatch = /edit-resume\/Interests\/(\d+)/.exec(html) ?? /my-resume-details\/(\d+)/.exec(html);
  const resumeId = resumeMatch ? Number(resumeMatch[1]) : null;
  const resumeUrl = absolute($('a[href*="/files/files/"]').first().attr("href"));
  const tanitResumeUrl = absolute($('a[href*="download_pdf_version"]').first().attr("href"));

  return {
    name,
    email,
    birth,
    governorate,
    application_count: applicationCount,
    resume_id: Number.isFinite(resumeId) ? resumeId : null,
    resume_url: resumeUrl,
    tanit_resume_url: tanitResumeUrl,
    form_token: formToken,
  };
}

export function parseSavedJobsPage(html: string, finalUrl: string): SavedJobsPage {
  const parsed = parseSearchPage(html, finalUrl);
  if (parsed.cards.length > 0) {
    return { total: parsed.cards.length, jobs: parsed.cards };
  }
  const $ = cheerio.load(html);
  const jobs: JobCard[] = [];
  $(".saved-job, .listing-item").each((_, element) => {
    const card = $(element);
    const link = card.find("a[href*='/job/']").first();
    const url = absolute(link.attr("href"), finalUrl);
    const id = url ? jobIdFromUrl(url) : null;
    if (!url || !id) return;
    jobs.push({
      id,
      title: clean(link.text()) || clean(card.find(".listing-item__title").text()),
      url,
      company: clean(card.find(".listing-item__company").text()) || null,
      company_url: null,
      location: clean(card.find(".listing-item__location").text()) || null,
      contract: null,
      summary: clean(card.find(".listing-item__summary").text()),
      date: clean(card.find(".listing-item__date").text()) || null,
      featured: false,
      logo: null,
    });
  });
  return { total: jobs.length, jobs };
}

export type ResumeSection = "Experience" | "Education";

export interface ResumeEntry {
  /** Job title, or degree / specialty. */
  title: string;
  /** Employer, or school. */
  org: string;
  /** YYYY-MM. Empty when the site has no date. */
  from: string;
  to: string;
  current: boolean;
  /** Experience only; education has no description field. */
  description: string;
}

export interface ResumeSectionPage {
  /** Hidden inputs of the editor form (action, listing_id, form_token, ...) that must be posted back. */
  base: Array<[string, string]>;
  entries: ResumeEntry[];
}

function jsString(source: string, key: string): string {
  const match = new RegExp(`\\b${key}:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(source);
  if (!match) return "";
  try {
    // The page may embed raw line breaks inside the literal, which JSON rejects.
    // addslashes() style output also escapes apostrophes (\'), which JSON does not allow.
    const literal = match[1]
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t")
      .replace(/\\'/g, "'");
    return String(JSON.parse(literal));
  } catch {
    return "";
  }
}

/**
 * Read one list of /edit-resume/<Section>/<id>. The page embeds it as
 * experiences.push({title, org, start_date, end_date, desc, is_current}) (or educations.push)
 * calls, builds hidden WorkExperience[...] / Education[...] inputs from them in the browser,
 * and "Valider" posts the whole list.
 */
export function parseResumeSection(html: string, section: ResumeSection): ResumeSectionPage {
  const $ = cheerio.load(html);
  const form = $("#editListingForm");
  if (form.length === 0) {
    throw new AppError("PARSE_FAILED", `TanitJobs ${section} editor form was not found.`);
  }
  const base: Array<[string, string]> = [];
  form.find("input[type='hidden']").each((_, element) => {
    const name = $(element).attr("name") ?? "";
    if (!name || /^(WorkExperience|Education)\[/.test(name) || name === "action_add") return;
    base.push([name, $(element).attr("value") ?? ""]);
  });
  const array = section === "Experience" ? "experiences" : "educations";
  const entries: ResumeEntry[] = [];
  for (const match of html.matchAll(new RegExp(`${array}\\.push\\(\\{([\\s\\S]*?)\\}\\);`, "g"))) {
    const body = match[1];
    entries.push({
      title: jsString(body, "title"),
      org: jsString(body, "org"),
      from: jsString(body, "start_date"),
      to: jsString(body, "end_date"),
      current: jsString(body, "is_current") === "1",
      description: jsString(body, "desc"),
    });
  }
  return { base, entries };
}
