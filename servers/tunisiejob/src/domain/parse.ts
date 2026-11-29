import { load, type CheerioAPI } from "cheerio";
import { decodeEntities, htmlToText, truncate, absoluteUrl } from "job-application-core";

export interface JobCard {
  id: string;
  internal: boolean;
  source: string;
  url: string;
  title: string;
  company: string | null;
  location: string | null;
  contract: string | null;
  industry: string | null;
  date: string | null;
  salary: string | null;
  summary: string | null;
}

export interface JobDetail {
  id: string;
  internal: boolean;
  source: string;
  url: string;
  title: string;
  company: string | null;
  company_url: string | null;
  location: string | null;
  contract: string | null;
  work_mode: string | null;
  salary: string | null;
  experience: string | null;
  education: string | null;
  sector: string | null;
  date_posted: string | null;
  valid_through: string | null;
  expired: boolean;
  applied: boolean;
  apply_url: string | null;
  external_url: string | null;
  source_label: string | null;
  description: string;
  description_text: string;
}

export interface ApplyForm {
  job_id: string;
  title: string | null;
  company: string | null;
  action: string;
  token: string;
  applicant: {
    name: string | null;
    email: string | null;
    phone: string | null;
    experience: string | null;
  };
  cover_letter: string;
  has_cover_letter_field: boolean;
}

export interface ProfileExperience {
  title: string;
  company: string;
  start: string;
  end: string;
  description: string;
}

export interface ProfileEducation {
  degree: string;
  school: string;
  year: string;
  field: string;
}

export interface Profile {
  completion: number | null;
  first_name: string;
  last_name: string;
  email: string;
  phone_country_code: string;
  phone: string;
  governorate: string;
  location: string;
  experience_years: string;
  desired_position: string;
  desired_salary: string;
  availability: string;
  skills: string[];
  experiences: ProfileExperience[];
  education: ProfileEducation[];
  certificates: string[];
  missing: string[];
  cv_url: string | null;
  delete_form_present: boolean;
}

export interface ApplicationRow {
  job_id: string | null;
  title: string | null;
  company: string | null;
  status: string | null;
  applied_at: string | null;
  url: string | null;
}

function clean(value: string | undefined | null): string {
  return (value ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function jsonLdBlocks($: CheerioAPI): unknown[] {
  const blocks: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    const raw = $(element).contents().text().trim();
    if (!raw) return;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // Ignore malformed structured data; the HTML fallbacks still work.
    }
  });
  return blocks;
}

function jobPosting($: CheerioAPI): Record<string, any> | null {
  for (const block of jsonLdBlocks($)) {
    for (const node of Array.isArray(block) ? block : [block]) {
      if (!node || typeof node !== "object") continue;
      const record = node as Record<string, any>;
      if (record["@type"] === "JobPosting") return record;
      if (Array.isArray(record["@graph"])) {
        const found = record["@graph"].find((item: any) => item?.["@type"] === "JobPosting");
        if (found) return found;
      }
    }
  }
  return null;
}

function addressText(address: Record<string, any> | undefined): string | null {
  if (!address) return null;
  const parts = [address.addressLocality, address.addressRegion, address.addressCountry]
    .map((part) => (typeof part === "string" ? part.trim() : part?.name))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function salaryFromJsonLd(salary: Record<string, any> | undefined): string | null {
  if (!salary) return null;
  const currency = salary.currency ?? "";
  const value = salary.value;
  if (typeof value === "number") return `${value} ${currency}`.trim();
  if (value && typeof value === "object") {
    const min = value.minValue ?? value.value;
    const max = value.maxValue;
    if (min !== undefined && max !== undefined) return `${min} - ${max} ${currency}`.trim();
    if (min !== undefined) return `${min} ${currency}`.trim();
  }
  return null;
}

export function parseJobId(url: string): string {
  const hex = /\/jobs\/([0-9a-f]{20,})\//i.exec(url)?.[1];
  if (hex) return hex;
  const external = /\/jobs\/external\/([^/]+)\/([^/]+)\//i.exec(url);
  if (external) return `${external[1]}:${external[2]}`;
  return url;
}

/** True for offers hosted on TunisieJob itself (they have an in-site apply form). */
export function isInternalJobUrl(url: string): boolean {
  return /\/jobs\/[0-9a-f]{20,}\//i.test(url) && !/\/jobs\/external\//i.test(url);
}

export function parseSearchPage(
  html: string,
  baseUrl: string,
): { total: number; cards: JobCard[]; has_next: boolean; next_page: number | null } {
  const $ = load(html);
  const bodyText = clean($("body").text());
  const totalMatch = /(\d+)\s+offres?\s+avec les crit/i.exec(bodyText);
  const total = totalMatch ? Number(totalMatch[1]) : 0;

  const cards: JobCard[] = [];
  const seen = new Set<string>();
  $("a.job-card").each((_, element) => {
    const link = $(element);
    const href = link.attr("href");
    if (!href) return;
    const url = absoluteUrl(href, baseUrl);
    if (!url) return;
    const id = parseJobId(url);
    if (seen.has(id)) return;
    seen.add(id);
    const title = clean(link.attr("data-title")) || clean(link.find("h3").first().text());
    if (!title) return;
    const cardText = clean(link.text());
    const salary =
      /([\d\s.,]{2,20}?)\s*(?:-|–|—)\s*([\d\s.,]{2,20}?)\s*TND/i.exec(cardText)?.[0] ??
      (/non communiqu/i.test(cardText) ? null : null);
    cards.push({
      id,
      internal: isInternalJobUrl(url),
      source: clean(link.attr("data-source")) || (isInternalJobUrl(url) ? "plateforme rh" : "externe"),
      url,
      title,
      company: clean(link.attr("data-company")) || null,
      location: clean(link.attr("data-location")) || null,
      contract: clean(link.attr("data-contract")) || null,
      industry: clean(link.attr("data-industry")) || null,
      date: clean(link.attr("data-date")) || null,
      salary: salary ? clean(salary) : null,
      summary: truncate(clean(link.attr("data-description")).replace(/…$/, ""), 240) || null,
    });
  });

  const pageLinks = $('a[href*="page="]')
    .map((_, element) => $(element).attr("href") ?? "")
    .get();
  const nextPage = pageLinks
    .map((href) => Number(/[?&]page=(\d+)/.exec(href)?.[1] ?? 0))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((left, right) => left - right)[0];
  return { total, cards, has_next: Boolean(nextPage), next_page: nextPage ?? null };
}

export function parseJobPage(html: string, baseUrl: string): JobDetail {
  const $ = load(html);
  const posting = jobPosting($);
  const text = clean($("body").text());

  const h1 = clean($("h1").first().text());
  const title = clean(posting?.title as string) || h1;
  const organization = posting?.hiringOrganization ?? {};
  const company = clean(organization.name) || clean($(".tj-oi-meta strong").first().text()) || null;
  const location =
    addressText(posting?.jobLocation?.address) || clean($(".tj-oi-meta").first().text()) || null;

  const facts = new Map<string, string>();
  $(".tj-oi-faits div").each((_, element) => {
    const label = clean($(element).find("dt").text()).toLowerCase();
    const value = clean($(element).find("dd").text());
    if (label && value) facts.set(label, value);
  });
  const fact = (...names: string[]): string | null => {
    for (const name of names) {
      for (const [label, value] of facts) {
        if (label.includes(name)) return value;
      }
    }
    return null;
  };

  const applyHref = $('a[href*="/apply/"]').first().attr("href");
  const applyUrl = applyHref ? absoluteUrl(applyHref, baseUrl) : null;
  const externalLink = $("a.tjo-postuler").first().attr("href");
  const externalUrl = externalLink ? absoluteUrl(externalLink, baseUrl) : null;
  const sourceLabel = clean(
    /Offre publi\S*e sur\s+([^\u2013\u2014-]+?)\s*(?:[\u2013\u2014-]|vous\b|$)/i.exec(text)?.[1] ??
      $(".tjo-cote strong").first().text(),
  );

  const identifier = posting?.identifier;
  const identifierValue =
    typeof identifier === "string"
      ? identifier
      : identifier && typeof identifier === "object"
        ? String(identifier.value ?? "")
        : "";
  // Keep one id convention across search cards and detail pages: the URL slug
  // is authoritative (hex id in-site, "<source>:<source id>" when aggregated).
  const urlId = parseJobId(baseUrl);
  const id = urlId === baseUrl ? identifierValue || urlId : urlId;

  const validThrough = (posting?.validThrough as string | undefined) ?? null;
  const expired =
    (validThrough ? Date.parse(validThrough) < Date.now() : false) ||
    /offre (?:expir\S*e|cl\S*tur\S*e)|n'est plus disponible/i.test(text);

  const descriptionHtml = typeof posting?.description === "string" ? posting.description : "";
  const descriptionText = clean(htmlToText(descriptionHtml)) || clean($(".tj-oi-description").text());

  return {
    id,
    internal: isInternalJobUrl(baseUrl),
    source: isInternalJobUrl(baseUrl) ? "plateforme rh" : sourceLabel || "externe",
    url: baseUrl,
    title,
    company,
    company_url: null,
    location,
    contract: fact("contrat"),
    work_mode: fact("mode de travail"),
    salary: fact("salaire") ?? salaryFromJsonLd(posting?.baseSalary),
    experience: fact("expérience"),
    education: fact("études", "niveau"),
    sector: fact("secteur"),
    date_posted: (posting?.datePosted as string | undefined) ?? null,
    valid_through: validThrough,
    expired,
    applied: /vous avez d\S*j\S* postul|d\S*j\S* candidat/i.test(text),
    apply_url: applyUrl,
    external_url: externalUrl,
    source_label: sourceLabel || null,
    description: descriptionHtml,
    description_text: truncate(descriptionText, 30_000),
  };
}

export function parseApplyPage(html: string, baseUrl: string): ApplyForm {
  const $ = load(html);
  const token = $('input[name="csrfmiddlewaretoken"]').first().attr("value") ?? "";
  const form = $("form")
    .filter((_, element) => $(element).find('textarea[name="cover_letter"]').length > 0)
    .first();
  const action = form.attr("action") || baseUrl;
  const coverLetter = clean(form.find('textarea[name="cover_letter"]').text());
  const title = clean($("h2").first().text()) || clean($("h1").first().text()) || null;

  const facts = new Map<string, string>();
  $(".tj-oi-action, main").find("dt").each((_, element) => {
    const label = clean($(element).text()).toLowerCase();
    const value = clean($(element).next("dd").text());
    if (label && value) facts.set(label, value);
  });

  return {
    job_id: parseJobId(baseUrl),
    title,
    company: clean($("h2").first().text()).includes(" - ")
      ? clean($("h2").first().text()).split(" - ").slice(1).join(" - ")
      : null,
    action: absoluteUrl(action, baseUrl) ?? baseUrl,
    token,
    applicant: {
      name: facts.get("nom complet") ?? null,
      email: facts.get("email") ?? null,
      phone: facts.get("téléphone") ?? facts.get("telephone") ?? null,
      experience: facts.get("expérience") ?? facts.get("experience") ?? null,
    },
    cover_letter: coverLetter,
    has_cover_letter_field: form.length > 0,
  };
}

function fieldValue($: CheerioAPI, name: string): string {
  const input = $(`[name="${name}"]`).first();
  if (!input.length) return "";
  if (input.is("select")) return clean(input.find("option[selected]").attr("value") ?? input.attr("value") ?? "");
  return clean(input.attr("value") ?? "");
}

export function parseProfilePage(html: string, baseUrl: string): Profile {
  const $ = load(html);
  const text = clean($("body").text());
  const completion = Number(/Profil complet\s*(?:à|a)\s*(\d+)\s*%/i.exec(text)?.[1] ?? NaN);

  const skillsRaw = $('input[name="skills"]').first().attr("value") ?? "[]";
  let skills: string[] = [];
  try {
    const parsed = JSON.parse(skillsRaw) as unknown;
    if (Array.isArray(parsed)) skills = parsed.map((entry) => clean(String(entry))).filter(Boolean);
    else if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const list = Array.isArray(record.skills) ? record.skills : [];
      skills = list.map((entry) => clean(String(entry))).filter(Boolean);
    }
  } catch {
    skills = [];
  }

  const experiences: ProfileExperience[] = [];
  const expIndexes = new Set<number>();
  $('input[name^="exp_title_"]').each((_, element) => {
    const match = /^exp_title_(\d+)$/.exec($(element).attr("name") ?? "");
    if (match) expIndexes.add(Number(match[1]));
  });
  for (const index of [...expIndexes].sort((left, right) => left - right)) {
    experiences.push({
      title: fieldValue($, `exp_title_${index}`),
      company: fieldValue($, `exp_company_${index}`),
      start: fieldValue($, `exp_start_${index}`),
      end: fieldValue($, `exp_end_${index}`),
      description: clean($(`[name="exp_description_${index}"]`).first().text()),
    });
  }

  const education: ProfileEducation[] = [];
  const eduIndexes = new Set<number>();
  $('select[name^="edu_degree_"]').each((_, element) => {
    const match = /^edu_degree_(\d+)$/.exec($(element).attr("name") ?? "");
    if (match) eduIndexes.add(Number(match[1]));
  });
  for (const index of [...eduIndexes].sort((left, right) => left - right)) {
    education.push({
      degree: fieldValue($, `edu_degree_${index}`),
      school: fieldValue($, `edu_school_${index}`),
      year: fieldValue($, `edu_year_${index}`),
      field: fieldValue($, `edu_field_${index}`),
    });
  }

  const certificates: string[] = [];
  $('input[name^="cert_name_"]').each((_, element) => {
    const value = clean($(element).attr("value"));
    if (value) certificates.push(value);
  });

  const missing: string[] = [];
  for (const match of html.matchAll(/<span[^>]*class="[^"]*(?:tj-vide|tj-manque|text-amber)[^"]*"[^>]*>([\s\S]{0,80}?)<\/span>/g)) {
    const value = clean(match[1]);
    if (value) missing.push(value);
  }

  const cvHref = $('#cv-download, a[href*="/cv-generator/"], a[href*="/cv/"]').first().attr("href");

  // The governorate/locality selects are filled by JavaScript from
  // /accounts/api/tunisia-locations/, so the saved values only exist in the
  // inline bootstrap script. Read them from there instead of the empty <select>.
  const scriptLocation = /const\s+currentLocation\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(html)?.[1] ?? "";
  const scriptGovernorate = /const\s+currentGovernorate\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(html)?.[1] ?? "";

  return {
    completion: Number.isFinite(completion) ? completion : null,
    first_name: fieldValue($, "first_name"),
    last_name: fieldValue($, "last_name"),
    email: fieldValue($, "email"),
    phone_country_code: fieldValue($, "phone_country_code"),
    phone: fieldValue($, "phone"),
    governorate: fieldValue($, "governorate") || clean(scriptGovernorate),
    location: fieldValue($, "location") || clean(scriptLocation),
    experience_years: fieldValue($, "experience_years"),
    desired_position: fieldValue($, "desired_position"),
    desired_salary: fieldValue($, "desired_salary"),
    availability: fieldValue($, "availability"),
    skills,
    experiences,
    education,
    certificates,
    missing,
    cv_url: cvHref ? absoluteUrl(cvHref, baseUrl) : null,
    delete_form_present: /Supprimer le compte/i.test(text),
  };
}

export function parseApplicationsPage(html: string, baseUrl: string): {
  total: number | null;
  rows: ApplicationRow[];
} {
  const $ = load(html);
  const text = clean($("body").text());
  const totalMatch = /(\d+)\s+candidatures?\s+envoy/i.exec(text);
  const total = totalMatch ? Number(totalMatch[1]) : null;

  const rows: ApplicationRow[] = [];
  const seen = new Set<string>();
  $('a[href*="/jobs/"]').each((_, element) => {
    const link = $(element);
    const href = link.attr("href");
    if (!href) return;
    const url = absoluteUrl(href, baseUrl);
    if (!url) return;
    const id = parseJobId(url);
    // parseJobId falls back to the URL itself: only a real job link has an id.
    // Without this, the header navigation ("Offres d'emploi" -> /jobs/,
    // "International" -> /jobs/international/) appeared as applications on an
    // empty list (seen 2026-11-26).
    if (id === url) return;
    if (seen.has(id)) return;
    const title = clean(link.text());
    if (!title || title.length > 160) return;
    const container = link.closest("article, li, div").first();
    const containerText = clean(container.text());
    const status =
      /(envoy\S*e|en attente|vue|consult\S*e|accept\S*e|refus\S*e|rejet\S*e|retenue)/i.exec(containerText)?.[1] ?? null;
    const date =
      /(\d{1,2}\s+\w+\s+\d{4}|\d{4}-\d{2}-\d{2})/.exec(containerText)?.[1] ?? null;
    const company = clean(container.find(".tj-societe, .tj-entreprise").first().text()) || null;
    seen.add(id);
    rows.push({ job_id: id, title, company, status, applied_at: date, url });
  });

  return { total, rows };
}

/**
 * Read the two-step registration form state so automation can register an
 * account without a human. Kept as a parser so it is unit-testable.
 */
export function parseRegistrationPage(html: string): {
  token: string;
  fields: string[];
  username_present: boolean;
} {
  const $ = load(html);
  return {
    token: $('input[name="csrfmiddlewaretoken"]').first().attr("value") ?? "",
    fields: $('input[name], select[name], textarea[name]')
      .map((_, element) => $(element).attr("name") ?? "")
      .get()
      .filter(Boolean),
    username_present: $('input[name="username"]').length > 0,
  };
}

export function decodeText(value: string): string {
  return clean(decodeEntities(value));
}
