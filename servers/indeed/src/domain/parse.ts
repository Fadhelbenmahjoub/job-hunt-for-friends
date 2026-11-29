import * as cheerio from "cheerio";

export interface JobCard {
  key: string;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  salary: string | null;
  summary: string;
  date: string | null;
  easy_apply: boolean;
}

export interface JobDetail {
  key: string;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  salary: string | null;
  date_posted: string | null;
  valid_through: string | null;
  employment_type: string[];
  description_text: string;
  description_html: string;
  easy_apply: boolean;
  apply_url: string | null;
}

export interface PayPreference {
  minimum_pay: string | null;
  pay_period: string | null;
  step_title: string | null;
  progress: string | null;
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

export function htmlToText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  return clean($.root().text());
}

export function parseSearchPage(html: string, baseUrl: string): { total: number | null; jobs: JobCard[] } {
  const $ = cheerio.load(html);
  // Indeed stopped rendering a result count: the only number left is the marketing title
  // ("Now Hiring: 50 Full Stack Developer Jobs"), which is not a total. Report unknown as null
  // instead of 0, so a sweep does not mistake a working board for an empty one (2026-11-19).
  const heading = clean($("h1").first().text());
  const countEl = clean($("[class*=jobsearch-JobCountAndSortPane-jobCount]").first().text());
  const raw = /([\d,]+)\s+.*?jobs?/i.exec(countEl)?.[1] ?? /([\d,]+)\s+.*?jobs?/i.exec(heading)?.[1];
  const total = raw ? Number(raw.replace(/,/g, "")) : null;
  const jobs: JobCard[] = [];
  const seen = new Set<string>();
  $(".job_seen_beacon").each((_, element) => {
    const card = $(element);
    const link = card.find("a[data-jk]").first();
    // The title span's id (jobTitle-<key>) is the real job key. Some result links carry a different, decoy
    // data-jk (a hex counting sequence) for a job that is already listed; trust the span and skip repeats.
    const spanKey = /^jobTitle-([a-f0-9]{8,})$/i.exec(link.find("span[id^='jobTitle-']").attr("id") ?? "")?.[1];
    const key = spanKey ?? link.attr("data-jk");
    const title = clean(link.find("span[title]").attr("title") ?? link.text());
    if (!key || !title || seen.has(key)) return;
    const company = clean(card.find('[data-testid="company-name"]').first().text()) || null;
    const location = clean(card.find('[data-testid="text-location"]').first().text()) || null;
    const salary = clean(card.find('[data-testid="attribute_snippet_testid"]').first().text()) || null;
    const summary = clean(card.find(".job-snippet").first().text());
    const date = clean(card.find('[data-testid="myJobsStateDate"]').first().text()) || null;
    const text = clean(card.text());
    const easyApply = /Easily apply/i.test(text);
    seen.add(key);
    jobs.push({
      key,
      title,
      url: `https://www.indeed.com/viewjob?jk=${key}`,
      company,
      location,
      salary,
      summary,
      date,
      easy_apply: easyApply,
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

/** Split an element's leaf text nodes into trimmed, non-empty lines. */
function elementLines($: cheerio.CheerioAPI, selector: string): string[] {
  const root = $(selector).first();
  if (root.length === 0) return [];
  const leaves = root
    .find("div, span, li, p")
    .filter((_, element) => $(element).children().length === 0);
  const lines = leaves
    .map((_, element) => clean($(element).text()))
    .get()
    .filter((line): line is string => Boolean(line));
  if (lines.length > 0) return lines;
  const single = clean(root.text());
  return single ? [single] : [];
}

const SALARY_PATTERN =
  /(?:[A-Z]{3}\s*)?\$?\s?[\d,.]+(?:\s*(?:-|–|to)\s*\$?\s?[\d,.]+)?\s*(?:an?|per)\s*(?:hour|year|month|week|day)/i;

/** Indeed's current client-rendered viewjob DOM, without JSON-LD. */
function parseJobDom($: cheerio.CheerioAPI): {
  title: string;
  company: string | null;
  location: string | null;
  salary: string | null;
  employment_type: string[];
  description_text: string;
  easy_apply: boolean;
} {
  const title = clean($('[data-testid="vj-job-title"]').first().text());
  const company = clean($('[data-testid="vj-company-name"]').first().text()) || null;
  const meta = elementLines($, '[data-testid="company-info-metadata"]');
  const header = elementLines($, '[data-testid="desktop-job-header"]');
  const summary = elementLines($, '[data-testid="structured-job-summary"]');

  const remote = meta.some((line) => /^remote$/i.test(line)) || header.some((line) => /^remote$/i.test(line));
  const locationParts = meta.filter(
    (line) => line !== company && !/^remote$/i.test(line) && line.length < 120,
  );
  const location = locationParts.length
    ? `${locationParts.join(", ")}${remote ? " (Remote)" : ""}`
    : remote
      ? "Remote"
      : null;

  const salary =
    header.find((line) => SALARY_PATTERN.test(line)) ??
    summary.find((line) => SALARY_PATTERN.test(line)) ??
    null;

  const employment = [...header, ...summary].filter((line) =>
    /^(full-time|part-time|contract|temporary|internship|permanent|freelance)$/i.test(line.trim()),
  );

  let description = "";
  const content = $('[data-testid="viewjob-job-content"]').first();
  if (content.length > 0) {
    description = htmlToText(content.html() ?? "");
    const marker = /full job description/i.exec(description);
    if (marker) description = description.slice(marker.index + marker[0].length).trim();
  }
  if (!description) {
    const body = htmlToText($("body").html() ?? "");
    const marker = /full job description/i.exec(body);
    if (marker) description = body.slice(marker.index + marker[0].length).trim();
  }

  const easyApply =
    $('[data-testid="viewjob-indeed-apply"], [data-testid="indeedApplyButton"], a[href*="smartapply"]').length > 0 ||
    /apply with indeed/i.test(clean($("body").text()));

  return {
    title,
    company,
    location,
    salary,
    employment_type: Array.from(new Set(employment.map((line) => line.trim()))),
    description_text: description,
    easy_apply: easyApply,
  };
}

export function parseJobPage(html: string, finalUrl: string): JobDetail {
  const $ = cheerio.load(html);
  const data = findJobPosting($);
  const dom = parseJobDom($);
  const key = new URL(finalUrl).searchParams.get("jk") ?? /jk=([^&]+)/.exec(finalUrl)?.[1] ?? "";
  const title = clean(String(data?.title ?? "")) || dom.title || clean($("h1").first().text());
  const company =
    clean(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.name ?? "")) ||
    dom.company;
  const address = ((data?.jobLocation as Record<string, unknown> | undefined)?.address ?? {}) as Record<string, any>;
  const jsonLocation =
    [address.addressLocality, address.addressRegion, address.addressCountry]
      .map((value) => (value && typeof value === "object" ? String(value.name ?? "") : String(value ?? "")))
      .map((value) => value.trim())
      .filter(Boolean)
      .join(", ") || null;
  const descriptionHtml = String(data?.description ?? "");
  const descriptionText = descriptionHtml ? htmlToText(descriptionHtml) : dom.description_text;
  const employment = data?.employmentType;
  const employmentType = Array.isArray(employment)
    ? employment.map(String)
    : employment
      ? [String(employment)]
      : dom.employment_type;
  const applyLink = $('a[href*="/apply"], a[href*="smartapply"]').first().attr("href");
  return {
    key,
    title,
    url: finalUrl,
    company: company || null,
    location: jsonLocation || dom.location,
    salary: dom.salary,
    date_posted: data?.datePosted ? String(data.datePosted) : null,
    valid_through: data?.validThrough ? String(data.validThrough) : null,
    employment_type: employmentType,
    description_text: descriptionText,
    description_html: descriptionHtml,
    easy_apply: dom.easy_apply,
    apply_url: absolute(applyLink, finalUrl),
  };
}

export interface IndeedPreferences {
  job_titles: string[];
  minimum_pay: string | null;
  pay_period: string | null;
  minimum_pay_display: string | null;
  commute: string | null;
  job_types: string[];
  work_areas: string[];
  availability: string | null;
}

const PREFERENCE_HEADINGS = [
  "Job titles",
  "Minimum base pay",
  "Commute",
  "Job types",
  "Work schedule",
  "Work areas",
  "Relocation",
  "Availability",
];

/**
 * The Preferences tab (profile.indeed.com/preferences) is a stacked list of
 * headings and values, and pageText gives it one line per value. Read it by
 * section instead of guessing at the markup: the onboarding wizard's own page
 * only exists while onboarding is unfinished.
 */
export function parsePreferencesText(text: string): IndeedPreferences {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const section = (name: string): string[] => {
    const index = lines.findIndex((line) => line.toLowerCase() === name.toLowerCase());
    if (index < 0) return [];
    const values: string[] = [];
    for (const line of lines.slice(index + 1)) {
      if (PREFERENCE_HEADINGS.some((heading) => line.toLowerCase() === heading.toLowerCase())) break;
      if (/^employers (can|can't)/i.test(line)) break;
      if (line === "©" || /^©/.test(line)) break;
      values.push(line);
    }
    return values;
  };
  const pay = section("Minimum base pay")[0] ?? null;
  const payMatch = pay
    ? /\$?\s*([\d][\d,.]*)\s*(?:per\s+)?(month|year|hour|week|day)?/i.exec(pay)
    : null;
  return {
    job_titles: section("Job titles"),
    minimum_pay: payMatch?.[1]?.replace(/,/g, "") ?? null,
    pay_period: payMatch?.[2]?.toLowerCase() ?? null,
    minimum_pay_display: pay,
    commute: section("Commute")[0] ?? null,
    job_types: section("Job types"),
    work_areas: section("Work areas"),
    availability: section("Availability")[0] ?? null,
  };
}

export function parsePayPage(html: string): PayPreference {
  const $ = cheerio.load(html);
  const text = clean($("body").text());
  const stepTitle = /(What's the lowest pay[^?]*\?)/i.exec(text)?.[1] ?? null;
  const progress = /(\d{1,3}%\s*complete)/i.exec(text)?.[1] ?? null;
  let minimumPay: string | null = null;
  $("input").each((_, el) => {
    const value = $(el).attr("value") ?? "";
    if (/\d/.test(value) && !minimumPay) minimumPay = value;
  });
  const payPeriod =
    $("button")
      .map((_, el) => clean($(el).text()))
      .get()
      .find((text) => /per (month|year|hour|week|day)/i.test(text)) ?? null;
  return { minimum_pay: minimumPay, pay_period: payPeriod, step_title: stepTitle, progress };
}

export function parseApplicationsPage(html: string, finalUrl: string): Array<{
  title: string;
  url: string;
  company: string | null;
  status: string | null;
  date: string | null;
}> {  const $ = cheerio.load(html);
  const results: Array<{ title: string; url: string; company: string | null; status: string | null; date: string | null }> = [];
  const seen = new Set<string>();
  $('a[href*="viewjob?jk="]').each((_, element) => {
    const link = $(element);
    const href = absolute(link.attr("href"), finalUrl);
    if (!href || seen.has(href)) return;
    const title = clean(link.text());
    if (!title || title.length > 160) return;
    const card = link.closest("li, div[class*='card'], div[class*='job']");
    const text = clean(card.text());
    seen.add(href);
    results.push({
      title,
      url: href,
      company: clean(card.find('[data-testid="company-name"]').text()) || null,
      status: /(Applied|Interviewing|Rejected|Reviewed|New)/i.exec(text)?.[1] ?? null,
      date: /\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b/.exec(text)?.[1] ?? null,
    });
  });
  return results;
}

export interface SavedJob {
  key: string;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  salary: string | null;
  saved_date: string | null;
}

export interface MyJobsEntry {
  key: string;
  title: string;
  url: string;
  company: string | null;
  location: string | null;
  status: string | null;
  status_date: string | null;
}

/**
 * Parse `myjobs.indeed.com/applied|saved`. Each entry is a viewjob link inside
 * a card whose text lines are: title, company, location, status.
 */
export function parseMyJobsPage(html: string, finalUrl: string): MyJobsEntry[] {
  const $ = cheerio.load(html);
  const entries: MyJobsEntry[] = [];
  const seen = new Set<string>();
  $('a[href*="viewjob?jk="]').each((_, element) => {
    const link = $(element);
    const href = absolute(link.attr("href"), finalUrl);
    if (!href) return;
    let key: string | null = null;
    try {
      key = new URL(href).searchParams.get("jk");
    } catch {
      key = null;
    }
    if (!key || seen.has(key)) return;

    const linkLines = clean(link.text())
      .replace(/\s*job description opens in a new window\s*/i, "")
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const title = linkLines[0] ?? clean(link.find("span[title]").attr("title"));
    if (!title || title.length > 200) return;

    let container = link.closest('header.atw-JobInfo, [class*="AppCard"], li, article, [data-testid*="job"]');
    if (container.length === 0) {
      container = link.parent();
      for (let depth = 0; depth < 4 && container.length > 0; depth += 1) {
        if (/(applied|interviewing|rejected|reviewed|invited)\b/i.test(container.text() ?? "")) break;
        container = container.parent();
      }
    }
    // The card's lines are separate elements with no line breaks between them in the markup, so read the
    // leaf elements (status, company, location, "Applied on Indeed on Sunday"), not newline-split text.
    const leafLines = container
      .find("div, span, p, li")
      .filter((__, node) => $(node).children().length === 0)
      .map((__, node) => clean($(node).text()))
      .get()
      .filter(Boolean);
    const lines = [
      ...new Set(
        leafLines.length > 0
          ? leafLines
          : (container.text() || "").split(/\n+/).map((line) => clean(line)).filter(Boolean),
      ),
    ];
    const titleIndex = lines.findIndex((line) => line.includes(title));
    const tail = titleIndex >= 0 ? lines.slice(titleIndex + 1) : lines;
    const statusLine = tail.find((line) =>
      /^(applied|interviewing|rejected|reviewed|new|invited|archived)\b/i.test(line),
    );
    const company = tail.find(
      (line) =>
        line !== statusLine &&
        !/^job description opens/i.test(line) &&
        !/^update status$/i.test(line) &&
        !/^(remote|on-site|hybrid)$/i.test(line),
    );
    const location = tail.find(
      (line) =>
        line !== company &&
        line !== statusLine &&
        /,\s*[A-Z]{2}\b|remote|tunis|sfax|sousse/i.test(line),
    );

    seen.add(key);
    entries.push({
      key,
      title,
      url: `https://www.indeed.com/viewjob?jk=${key}`,
      company: company ?? null,
      location: location ?? null,
      status: statusLine ?? null,
      status_date:
        tail.find((line) => /^(applied|updated|submitted)\s+on\b/i.test(line)) ??
        /(applied|updated|submitted)\s+(today|yesterday|\d+\s+days?\s+ago|[A-Za-z]{3,9}\s+\d{1,2})/i.exec(tail.join(" "))?.[0] ??
        null,
    });
  });
  return entries;
}

/**
 * Parse `myjobs.indeed.com/saved`. The saved list uses the same card shell as
 * the applied list, so it reuses `parseMyJobsPage`.
 */
export function parseSavedJobsPage(html: string, finalUrl: string): SavedJob[] {
  return parseMyJobsPage(html, finalUrl).map((entry) => ({
    key: entry.key,
    title: entry.title,
    url: entry.url,
    company: entry.company,
    location: entry.location,
    salary: null,
    saved_date: entry.status_date,
  }));
}
