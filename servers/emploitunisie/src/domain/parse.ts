import * as cheerio from "cheerio";

export interface JobCard {
  id: number;
  title: string;
  url: string;
  company: string | null;
  company_url: string | null;
  location: string | null;
  contract: string | null;
  experience: string | null;
  education: string | null;
  skills: string[];
  date: string | null;
  summary: string;
}

export interface JobDetail {
  id: number;
  title: string;
  url: string;
  company: string | null;
  company_url: string | null;
  location: string | null;
  contract_type: string | null;
  experience: string | null;
  education: string | null;
  skills: string[];
  sector: string | null;
  website: string | null;
  date_posted: string | null;
  valid_through: string | null;
  description_text: string;
  description_html: string;
  apply_url: string;
  closed: boolean;
}

export interface CompanyPage {
  id: number | null;
  name: string;
  url: string;
  sector: string | null;
  website: string | null;
  description: string;
  jobs: JobCard[];
}

export interface ApplyField {
  name: string;
  type: string;
  required: boolean;
  label: string;
  value: string;
  options?: Array<{ value: string; label: string; selected: boolean }>;
}

export interface ApplyForm {
  url: string;
  action: string;
  method: string;
  fields: ApplyField[];
  requires_login: boolean;
  already_applied: boolean;
  closed: boolean;
  job_id: string | null;
}

const ABSOLUTE = /^https?:\/\//i;

function absolute(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  if (ABSOLUTE.test(href)) return href;
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

function clean(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Node id is the trailing number of `/offre-emploi-tunisie/<slug>-<id>`. */
export function jobIdFromUrl(url: string): number | null {
  const match = /-(\d+)(?:[?#].*)?$/.exec(url);
  return match ? Number(match[1]) : null;
}

function fieldValue(label: string, text: string): string | null {
  const pattern = new RegExp(`${label}\\s*:\\s*([^\\n]+)`, "i");
  const match = pattern.exec(text);
  if (!match) return null;
  // The page text is whitespace-collapsed, so a value would otherwise swallow
  // every following block; cut it at the next known label.
  const value = clean(match[1])
    .replace(/\s+(Site Internet|Offres d.emploi|Description de l.entreprise|Adresse|Téléphone)\b.*$/i, "")
    .slice(0, 240)
    .trim();
  return value || null;
}

function parseCard($: cheerio.CheerioAPI, element: unknown, base: string): JobCard | null {
  const card = $(element as never);
  const link = card.find("h3 a").first();
  const href = absolute(link.attr("href"), base);
  if (!href) return null;
  const id = jobIdFromUrl(href);
  if (!id) return null;

  const listText = card.find("ul li").map((_, item) => clean($(item).text())).get().join("\n");
  const skillsRaw = fieldValue("Compétences clés", listText);
  const date = card.find("time").first();
  const summary = clean(card.find(".card-job-description p").first().text());
  const companyLink = card.find("a.company-name").first();

  return {
    id,
    title: clean(link.attr("title")) || clean(link.text()),
    url: href,
    company: clean(companyLink.text()) || null,
    company_url: absolute(companyLink.attr("href"), base),
    location: fieldValue("Région de", listText),
    contract: fieldValue("Contrat proposé", listText) ?? fieldValue("Contrat", listText),
    experience: fieldValue("Niveau d'expérience", listText) ?? fieldValue("Niveau d´expérience", listText),
    education:
      fieldValue("Niveau d'études requis", listText) ?? fieldValue("Niveau d´études requis", listText),
    skills: skillsRaw ? skillsRaw.split(/\s*-\s*/).map(clean).filter(Boolean) : [],
    date: date.attr("datetime") ?? clean(date.text()) ?? null,
    summary,
  };
}

export function parseSearchPage(
  html: string,
  finalUrl: string,
): { total: number | null; page: number; jobs: JobCard[] } {
  const $ = cheerio.load(html);
  const jobs: JobCard[] = [];
  const seen = new Set<number>();
  $("div.card-job").each((_, element) => {
    const card = parseCard($, element, finalUrl);
    if (!card || seen.has(card.id)) return;
    seen.add(card.id);
    jobs.push(card);
  });

  const totalText = clean($("h2").filter((_, el) => /offres? d'emploi trouvée/i.test($(el).text())).first().text());
  const totalMatch = /([\d\s]+)\s+offres?/i.exec(totalText);
  const total = totalMatch ? Number(totalMatch[1].replace(/\s/g, "")) : null;
  const pageMatch = /[?&]page=(\d+)/.exec(finalUrl);

  return { total, page: pageMatch ? Number(pageMatch[1]) : 0, jobs };
}

/** Parse the schema.org JobPosting block. Drupal emits slightly invalid JSON
 * (raw control characters, trailing commas), so a sanitized retry is required. */
function parseJsonLd(html: string): Record<string, unknown> | null {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const block of blocks) {
    const raw = block[1];
    for (const candidate of [raw, raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/,\s*([}\]])/g, "$1")]) {
      try {
        const parsed = JSON.parse(candidate) as Record<string, unknown>;
        if (parsed && (parsed["@type"] === "JobPosting" || parsed["@type"] === "jobPosting")) return parsed;
      } catch {
        // Try the sanitized variant, then the next block.
      }
    }
  }
  return null;
}

function orgName(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return clean(value) || null;
  if (Array.isArray(value)) return orgName(value[0]);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return clean(String(record.name ?? "")) || null;
  }
  return null;
}

function locationName(value: unknown): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return locationName(value[0]);
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const address = (record.address && typeof record.address === "object" ? record.address : record) as Record<
    string,
    unknown
  >;
  const parts = [address.addressLocality, address.addressRegion, address.addressCountry]
    .map((part) => clean(String(part ?? "")))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function parseJobPage(html: string, finalUrl: string): JobDetail {
  const $ = cheerio.load(html);
  const jsonLd = parseJsonLd(html);
  const id = jobIdFromUrl(finalUrl) ?? Number(String(jsonLd?.identifier ?? "").match(/\d+/)?.[0] ?? 0);

  const summaryText = clean($(".card-block-summary").first().text());
  const pageText = clean($("body").text());
  const companyLink = $('a[href*="/recruteur/"]').first();

  const title =
    clean(String(jsonLd?.title ?? "")) ||
    clean($("h1").first().text()) ||
    clean($('meta[property="og:title"]').attr("content") ?? "");

  const descriptionHtml = String(jsonLd?.description ?? "");
  const fallbackDescription = $(".card-block.mt-3 .field, .card-block.mt-3").first().html() ?? "";
  const description = descriptionHtml || fallbackDescription;

  const summaryItem = (icon: string): string | null => {
    const value = clean($(`.card-block-summary li.${icon} span`).first().text());
    return value || null;
  };
  const contract =
    (Array.isArray(jsonLd?.employmentType)
      ? String(jsonLd?.employmentType?.[0] ?? "")
      : String(jsonLd?.employmentType ?? "")) ||
    summaryItem("file-signature") ||
    "";
  const experience = summaryItem("chart");
  const education = summaryItem("graduation-cap");
  const skillsRaw = fieldValue("Compétences clés", pageText);

  const validThrough = jsonLd?.validThrough ? String(jsonLd.validThrough) : null;
  const applyUrl = $("a[href*='#form-express-application']").first().attr("href");
  const closed =
    /offre (?:est )?(?:clôturée|expirée)|cette offre n'est plus disponible|n'accepte plus de candidatures/i.test(
      pageText,
    ) ||
    (validThrough ? Date.parse(validThrough) < Date.now() : false);

  const published =
    (jsonLd?.datePosted ? String(jsonLd.datePosted) : null) ||
    $("time").first().attr("datetime") ||
    (() => {
      const match = /Publiée le (\d{2})\.(\d{2})\.(\d{4})/i.exec(clean($("body").text()));
      return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
    })();

  return {
    id: Number.isFinite(id) ? id : 0,
    title,
    url: finalUrl,
    company:
      orgName(jsonLd?.hiringOrganization) ||
      clean($(".card-block-summary a[href*='/recruteur/']").first().text()) ||
      clean($(".card-block h3").first().text()) ||
      null,
    company_url: absolute(companyLink.attr("href"), finalUrl),
    location: locationName(jsonLd?.jobLocation) ?? summaryItem("location-dot"),
    contract_type: clean(contract) || null,
    experience: experience ? clean(experience) : null,
    education: education ? clean(education) : null,
    skills: skillsRaw ? skillsRaw.split(/\s*-\s*/).map(clean).filter(Boolean) : [],
    sector: clean($(".field-name-field-entreprise-secteur .field-item").first().text()) || null,
    website:
      clean(
        $(".card-block a[href^='http']")
          .filter((_, el) => !/emploitunisie\.com/i.test($(el).attr("href") ?? ""))
          .first()
          .attr("href") ?? "",
      ) || null,
    date_posted: published,
    valid_through: validThrough,
    description_text: clean(cheerio.load(description || "").text()).slice(0, 60_000),
    description_html: description.slice(0, 120_000),
    apply_url: absolute(applyUrl, finalUrl) ?? `${finalUrl}#form-express-application`,
    closed,
  };
}

/**
 * Read `Label : value` from a single page block. Recruiter pages are flat, so
 * scanning the whole body would let a value run into the next section.
 */
function labelledBlock($: cheerio.CheerioAPI, labels: string[]): string | null {
  let found: string | null = null;
  $("p, li, div").each((_, element) => {
    if (found) return;
    const el = $(element);
    // Only leaf-ish blocks; parents would repeat their children's text.
    if (el.find("p, li, div").length > 0) return;
    const text = clean(el.text());
    if (!text || text.length > 200) return;
    for (const label of labels) {
      const match = new RegExp(`^${label}\\s*[:\\u00b7]\\s*(.+)$`, "i").exec(text);
      if (match) {
        found = clean(match[1]) || null;
        return;
      }
    }
  });
  return found;
}

export function parseCompanyPage(html: string, finalUrl: string): CompanyPage {
  const $ = cheerio.load(html);
  const idMatch = /\/recruteur\/(\d+)/.exec(finalUrl);
  const jobs: JobCard[] = [];
  $("div.card-job").each((_, element) => {
    const card = parseCard($, element, finalUrl);
    if (card) jobs.push(card);
  });
  return {
    id: idMatch ? Number(idMatch[1]) : null,
    name: clean($("h1").first().text()),
    url: finalUrl,
    sector:
      clean($(".field-name-field-entreprise-secteur .field-item").first().text()) ||
      labelledBlock($, ["Secteur d'activité", "Secteur d´activité", "Secteur"]) ||
      null,
    website: clean($("a[href^='http']").filter((_, el) => /site internet/i.test($(el).text())).first().attr("href") ?? "") || null,
    description: clean($(".card-block-content, .field-name-body").first().text()).slice(0, 8000),
    jobs,
  };
}

/** Read the express-application form: fields, labels, required flags, login state. */
export function parseApplyForm(html: string, finalUrl: string): ApplyForm {
  const $ = cheerio.load(html);
  const form = $("#emacandidature-express-application-multistep").first();
  const fields: ApplyField[] = [];

  form.find("input, select, textarea").each((_, element) => {
    const el = $(element);
    const type = clean(el.attr("type") || element.tagName).toLowerCase();
    if (["hidden", "submit", "button", "image", "reset"].includes(type)) return;
    const name = el.attr("name");
    if (!name) return;
    if (/recaptcha|g-recaptcha|h-captcha/i.test(name)) return;
    const id = el.attr("id");
    const label =
      (id ? clean($(`label[for="${id}"]`).first().text()) : "") ||
      clean(el.closest(".form-group-item").find("label").first().text());
    const options =
      element.tagName === "select"
        ? el
            .find("option")
            .map((__, option) => ({
              value: clean($(option).attr("value")),
              label: clean($(option).text()),
              selected: $(option).attr("selected") !== undefined,
            }))
            .get()
        : undefined;
    fields.push({
      name,
      type: element.tagName === "select" ? "select" : type,
      required: el.attr("required") !== undefined || /required/i.test(clean(el.attr("class") ?? "")),
      label,
      value: clean(el.attr("value") ?? ""),
      options,
    });
  });

  const text = clean($("body").text());
  return {
    url: finalUrl,
    action: absolute(form.attr("action"), finalUrl) ?? finalUrl,
    method: (form.attr("method") || "post").toUpperCase(),
    fields,
    requires_login: /connectez vous à votre compte|me connecter/i.test(text) && form.length === 0,
    already_applied: /vous avez déjà postulé|déjà candidaté|déjà envoyé une candidature/i.test(text),
    closed: /offre (?:est )?(?:clôturée|expirée)|n'accepte plus de candidatures/i.test(text),
    job_id: clean(form.find('input[name="job_nid"]').attr("value") ?? "") || null,
  };
}
