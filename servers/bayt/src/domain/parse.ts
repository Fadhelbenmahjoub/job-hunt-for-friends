import * as cheerio from "cheerio";

export interface JobCard {
  id: number;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  date: string | null;
  summary: string;
  salary?: string | null;
  career_level?: string | null;
  /** True when the card carries Bayt's own Easy Apply button (apply with the saved CV, no employer site). */
  easy_apply?: boolean;
  /** True when "Apply" leaves Bayt for the employer's own site: the card has no Easy Apply button. */
  external?: boolean;
}

export interface JobDetail {
  id: number;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  date_posted: string | null;
  valid_through: string | null;
  employment_type: string[];
  description_text: string;
  description_html: string;
  apply_url: string | null;
  closed: boolean;
}

export interface FormField {
  name: string;
  type: string;
  value: string;
  checked: boolean;
  options?: Array<{ value: string; label: string; selected: boolean }>;
}

export interface ParsedForm {
  action: string;
  method: string;
  csrf: string | null;
  fields: FormField[];
}

export interface ApplyForm {
  action: string;
  csrf: string | null;
  email: string;
  phone_area: string;
  phone: string;
  cv_id: string;
  cvs: Array<{ value: string; label: string; selected: boolean }>;
}

export interface CvSummary {
  cv_reference: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  completion: number | null;
  cv_score: number | null;
  attachment: string | null;
  target_job: string | null;
  experience: string | null;
  education: string | null;
  skills: string[];
  languages: string[];
  missing: string[];
  page_text: string;
}

function clean(text: string | undefined | null): string {
  return (text ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function absolute(url: string | undefined, base: string): string | null {
  if (!url) return null;
  try {
    return new URL(url, base).toString();
  } catch {
    return null;
  }
}

function jobId(url: string): number | null {
  const match = /-(\d+)\/?$/.exec(url);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}

export function htmlToText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  return clean($.root().text());
}

export function parseCvPage(html: string): CvSummary {
  const $ = cheerio.load(html);
  const body = clean($("body").text());
  const pageText = clean($("main").text()) || body;
  const cvReference = /CV\d+/.exec(body)?.[0] ?? null;
  const email = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.exec(body)?.[0] ?? null;
  const phone = /\+\d{1,4}-\d{6,12}/.exec(body)?.[0] ?? null;
  const completion = Number(/(\d{1,3})%/.exec(body)?.[1] ?? 0) || null;
  const cvScore = Number(/(\d{1,3})%\s*Your CV score/i.exec(body)?.[1] ?? 0) || null;
  const attachment = /([A-Za-z0-9 ._()'-]+\.pdf)/i.exec(body)?.[1]?.trim() ?? null;
  const targetJob =
    /Target job title\s*(.+?)\s*Target job location/i.exec(body)?.[1]?.trim() ?? null;
  const experience =
    /Work experience\s*(.+?)\s*Education/i.exec(body)?.[1]?.trim() ?? null;
  const education = /Education\s*(.+?)\s*Trainings and Certifications/i.exec(body)?.[1]?.trim() ?? null;
  // Skills and languages are tag cards, not text runs: `clean()` collapses the
  // whitespace that used to separate them, so read the elements themselves.
  const skills = $("#skills .tag")
    .toArray()
    .map((element) => {
      const clone = $(element).clone();
      clone.find("a").remove();
      return clean(clone.text());
    })
    .filter((skill) => skill.length > 1 && skill.length < 60)
    .slice(0, 30);
  const languages = $('[id^="lang-item-"]')
    .toArray()
    .map((element) => {
      const name = clean($(element).find("h6").first().text());
      const level = clean($(element).find(".card-content p").first().text());
      if (!name) return "";
      return level ? `${name} (${level})` : name;
    })
    .filter((language) => language.length > 1 && language.length < 40)
    .slice(0, 10);
  const missing: string[] = [];
  $("a,button").each((_, el) => {
    const text = clean($(el).text());
    // "Adds 8%" is the CV-boost score panel, not a missing section, and an icon
    // button labelled just "Add"/"Verify" duplicates the sentence next to it.
    if (!/^(Add|Upload|Complete|Verify)\b/i.test(text) || /^Adds\b/i.test(text)) return;
    if (/^(Add|Verify)$/i.test(text)) return;
    if (text.length >= 100) return;
    if (attachment && /cv attachment/i.test(text)) return;
    if (!missing.includes(text)) missing.push(text);
  });

  return {
    cv_reference: cvReference,
    name: /Ahmed Ben Salah/.test(body) ? "Ahmed Ben Salah" : null,
    email,
    phone,
    completion,
    cv_score: cvScore,
    attachment,
    target_job: targetJob,
    experience,
    education,
    skills,
    languages,
    missing: missing.slice(0, 20),
    page_text: pageText.slice(0, 20_000),
  };
}

export function parseSearchPage(html: string, baseUrl: string): { total: number; jobs: JobCard[] } {
  const $ = cheerio.load(html);
  const body = clean($("body").text());
  const totalMatch = /([\d.,]+K?)\s+jobs found/i.exec(body);
  // "5.9K jobs found" is a rounded count; keep it numeric instead of "5.9000".
  const total = totalMatch
    ? /k/i.test(totalMatch[1])
      ? Math.round(Number.parseFloat(totalMatch[1].replace(/,/g, "")) * 1000)
      : Number(totalMatch[1].replace(/,/g, ""))
    : 0;
  const jobs: JobCard[] = [];
  const seen = new Set<number>();
  // Real result cards: <li data-js-job data-job-id>. Read each field from its own element, because the
  // flattened card text glues the title, company, summary and location together.
  $("li[data-js-job]").each((_, element) => {
    const card = $(element);
    const link = card.find("h2 a[href*='/jobs/']").first();
    const href = absolute(link.attr("href"), baseUrl);
    const id = Number(card.attr("data-job-id")) || (href ? jobId(href) : null);
    if (!href || !id || seen.has(id)) return;
    const title = clean(link.attr("title") || link.text());
    if (!title) return;
    const location = clean(card.find(".jb-label-location").first().text()).replace(/\s+,/g, ",") || null;
    const summary = clean(card.find(".jb-descr").first().text()).replace(/^Summary:\s*/i, "");
    const dateText = clean(card.find(".jb-date").first().text());
    // The Easy Apply button is the only reliable signal. The link's data-automation-is_external attribute
    // is named backwards: on a 30-card page (2026-11-20) it was "1" on every Easy Apply card and "0" on
    // every other one, so reading it as "external" selects exactly the hand-off jobs.
    const easyApply = card.find(".jb-easy-apply").length > 0;
    seen.add(id);
    jobs.push({
      id,
      title,
      url: href,
      // The company link lost its href and its /company/ path (2026-11-19): it is now
      // <a class="t-default" rel="nofollow">Smeetz</a> inside the wrapper. Match the anchor,
      // not a URL shape, or every card reports company: null.
      company: clean(card.find(".job-company-location-wrapper a").first().text()) || null,
      location,
      date: /(\d+\s+(?:hours?|days?|weeks?|months?)\s+ago|Yesterday|Today)/i.exec(dateText)?.[0] ?? null,
      summary: summary.slice(0, 400),
      salary: clean(card.find(".jb-label-salary").first().text()) || null,
      career_level: clean(card.find(".jb-label-careerlevel").first().text()) || null,
      easy_apply: easyApply,
      external: !easyApply,
    });
  });
  if (jobs.length > 0) return { total, jobs };
  // Fallback for pages without the card markup (older layouts).
  $('a[href*="/jobs/"]').each((_, element) => {
    const link = $(element);
    const href = absolute(link.attr("href"), baseUrl);
    if (!href) return;
    const id = jobId(href);
    if (!id || seen.has(id)) return;
    if (!/\/en\/[a-z-]+\/jobs\/[^/]+\/$/.test(href)) return;
    const title = clean(link.text());
    if (!title || title.length > 160) return;
    const container = link.closest("article, li, div[class*='card'], div[class*='job']").first();
    const text = clean(container.text());
    const date = /(\d+\s+(?:hours?|days?|months?)\s+ago|Yesterday|Today)/i.exec(text)?.[0] ?? null;
    const locationMatch = /([A-Za-zÀ-ÿ' -]+,\s*(?:Tunisia|UAE|Qatar|Saudi Arabia|Egypt|Kuwait|Jordan|Oman|Bahrain|Morocco|Algeria|Lebanon|Iraq|India|USA|Germany|France|Italy|Spain|Portugal))/i.exec(text);
    const companyMatch = /([A-Z][A-Za-z0-9&.' -]{2,60})\s+Summary:/i.exec(text);
    seen.add(id);
    jobs.push({
      id,
      title,
      url: href,
      company: companyMatch?.[1]?.trim() ?? null,
      location: locationMatch?.[1]?.trim() ?? null,
      date,
      summary: /Summary:\s*(.+?)(?:\s+[A-Z][A-Za-z ]+,\s|$)/i.exec(text)?.[1]?.slice(0, 300) ?? "",
    });
  });
  return { total, jobs };
}

function findJobPosting($: cheerio.CheerioAPI): Record<string, any> | null {
  let found: Record<string, any> | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text()) as unknown;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && typeof item === "object" && (item as Record<string, unknown>)["@type"] === "JobPosting") {
          found = item as Record<string, any>;
        }
      }
    } catch {
      // ignore
    }
  });
  return found;
}

export function parseJobPage(html: string, finalUrl: string): JobDetail {
  const $ = cheerio.load(html);
  const data = findJobPosting($);
  const id = Number(/(\d+)\/?$/.exec(finalUrl)?.[1] ?? 0);
  const title = clean(String(data?.title ?? $("h1").first().text()));
  const company = clean(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.name ?? "")) || null;
  const address = ((data?.jobLocation as Record<string, unknown> | undefined)?.address ?? {}) as Record<string, unknown>;
  const location = [address.addressLocality, address.addressRegion, address.addressCountry]
    .map((value) => (value && typeof value === "object" ? String((value as Record<string, unknown>).name ?? "") : String(value ?? "")))
    .map((value) => value.trim())
    .filter(Boolean)
    .join(", ") || null;
  const descriptionHtml = String(data?.description ?? "");
  const applyLink = $('a[href*="/job/apply/index/"]').first().attr("href");
  const body = clean($("body").text());
  const employment = data?.employmentType;
  return {
    id,
    title,
    url: finalUrl,
    company,
    location,
    date_posted: data?.datePosted ? String(data.datePosted) : null,
    valid_through: data?.validThrough ? String(data.validThrough) : null,
    employment_type: Array.isArray(employment) ? employment.map(String) : employment ? [String(employment)] : [],
    description_text: htmlToText(descriptionHtml),
    description_html: descriptionHtml,
    apply_url: absolute(applyLink, finalUrl),
    closed: !applyLink || /no longer accepting|application closed|job expired/i.test(body),
  };
}

/**
 * Bayt shows a hand-off page at `/en/job/apply/external/<id>/` when the
 * employer collects applications on its own site. There is no Easy Apply form
 * to fill there, so the caller must report an external application instead of
 * a parser failure.
 */
export function isExternalApplyUrl(url: string): boolean {
  return /\/job\/apply\/external\//i.test(url);
}

export function parseApplyForm(html: string, baseUrl: string): ApplyForm {
  const $ = cheerio.load(html);
  const form = $("#applyToJobFormID").first();
  if (!form.length) throw new Error("Bayt apply form not found.");
  const action = absolute(form.attr("action"), baseUrl) ?? baseUrl;
  const csrf = form.find('input[name="YII_CSRF_TOKEN"]').attr("value") ?? null;
  const email = form.find('input[name="applyToJobForm[emailField]"]').attr("value") ?? "";
  const phoneArea = form.find('select[name="applyToJobForm[mobPhoneAreaCode]"]').val()?.toString() ?? "216";
  const phone = form.find('input[name="applyToJobForm[phoneNum]"]').attr("value") ?? "";
  const cvSelect = form.find('select[name="applyToJobForm[cv_id]"]');
  const cvId = cvSelect.val()?.toString() ?? "";
  const cvs: Array<{ value: string; label: string; selected: boolean }> = [];
  cvSelect.find("option").each((_, option) => {
    const value = $(option).attr("value") ?? "";
    if (!value) return;
    cvs.push({ value, label: clean($(option).text()), selected: $(option).attr("selected") !== undefined });
  });
  return { action, csrf, email, phone_area: phoneArea, phone, cv_id: cvId, cvs };
}

export function parseCvForm(html: string, baseUrl: string): ParsedForm {
  const $ = cheerio.load(html);
  const form = $("form").first();
  if (!form.length) throw new Error("Bayt CV form not found.");
  const action = absolute(form.attr("action"), baseUrl) ?? baseUrl;
  const method = (form.attr("method") ?? "POST").toUpperCase();
  const csrf = form.find('input[name="YII_CSRF_TOKEN"]').attr("value") ?? null;
  const fields: FormField[] = [];
  form.find("input,select,textarea").each((_, element) => {
    const el = $(element);
    const name = el.attr("name");
    if (!name) return;
    const tag = element.tagName.toLowerCase();
    const type = tag === "select" ? "select" : tag === "textarea" ? "textarea" : (el.attr("type") ?? "text").toLowerCase();
    if (type === "select") {
      const options: Array<{ value: string; label: string; selected: boolean }> = [];
      el.find("option").each((_, option) => {
        options.push({
          value: $(option).attr("value") ?? "",
          label: clean($(option).text()),
          selected: $(option).attr("selected") !== undefined,
        });
      });
      fields.push({
        name,
        type,
        value: options.find((option) => option.selected)?.value ?? "",
        checked: false,
        options,
      });
      return;
    }
    fields.push({
      name,
      type,
      value: type === "textarea" ? clean(el.text()) : (el.attr("value") ?? ""),
      checked: el.attr("checked") !== undefined,
    });
  });
  return { action, method, csrf, fields };
}

export function parseApplicationsPage(html: string, baseUrl: string): Array<{
  title: string;
  url: string;
  company: string | null;
  date: string | null;
  status: string | null;
}> {
  const $ = cheerio.load(html);
  const results: Array<{ title: string; url: string; company: string | null; date: string | null; status: string | null }> = [];
  const seen = new Set<string>();
  // Each application is a card whose title is an <h6><a href=".../jobs/<slug>-<id>/">. Only those titles
  // count: the page chrome also links to "Jobs in Dubai" style search pages, which are not applications.
  $('h6 a[href*="/jobs/"]').each((_, element) => {
    const link = $(element);
    const href = absolute(link.attr("href"), baseUrl);
    if (!href || !/\/jobs\/[^/]+-\d{5,}\/?$/.test(href) || seen.has(href)) return;
    const title = clean(link.text());
    if (!title || title.length > 160) return;
    // The card is the nearest ancestor that holds the "Date applied:" row.
    let container = link.parent();
    for (let i = 0; i < 8 && container.length; i += 1) {
      if (/Date applied:/i.test(container.text())) break;
      container = container.parent();
    }
    if (!container.length || !/Date applied:/i.test(container.text())) return;
    const field = (label: RegExp): string | null => {
      let found: string | null = null;
      container.find("dt").each((__, dt) => {
        if (found === null && label.test($(dt).text())) found = clean($(dt).next("dd").text()) || null;
      });
      return found;
    };
    const company = clean(container.find("p.m0y").first().text()) || null;
    seen.add(href);
    results.push({ title, url: href, company, date: field(/Date applied/i), status: field(/Application status/i) });
  });
  return results;
}

const skillWords = (text: string): string[] => text.toUpperCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Which requested skills are new? A skill counts as already on the CV when every word of it appears in one
 * existing tag ("Python" is covered by "PYTHON PROGRAMMING LANGUAGE"; "Next.js" is not covered by "FLUX REACT JS").
 * Repeats inside the request are dropped; the typed spelling is kept for the ones to add.
 */
export function planSkillAdds(existing: string[], requested: string[]): { toAdd: string[]; already: string[] } {
  const tags = existing.map(skillWords);
  const toAdd: string[] = [];
  const already: string[] = [];
  const seen = new Set<string>();
  for (const raw of requested) {
    const skill = raw.trim();
    const words = skillWords(skill);
    const key = words.join(" ");
    if (!skill || words.length === 0 || seen.has(key)) continue;
    seen.add(key);
    (tags.some((tag) => words.every((word) => tag.includes(word))) ? already : toAdd).push(skill);
  }
  return { toAdd, already };
}
