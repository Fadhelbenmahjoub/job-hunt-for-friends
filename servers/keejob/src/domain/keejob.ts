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
  description_text: string;
  description_html: string;
  apply_url: string | null;
  closed: boolean;
  applied: boolean;
  favorited: boolean;
}

export interface DocumentRecord {
  id: number;
  title: string;
  type: string;
  size: string | null;
  updated: string | null;
  visibility: string | null;
  views: number | null;
  url: string | null;
  edit_url: string | null;
  main_cv: boolean;
}

export interface CoverLetterRecord {
  id: number;
  title: string;
  url: string | null;
  updated: string | null;
}

export interface ApplicationRecord {
  id: number;
  title: string;
  company: string | null;
  date: string | null;
  status: string | null;
  url: string;
  closed: boolean;
}

export interface ProfileSummary {
  completion: number | null;
  profile_text: string;
  edit_links: Record<string, string>;
  /** Every existing record id per section, so entries can be edited with get_form / update_profile. */
  record_ids: Record<string, Array<{ id: number; label: string }>>;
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

function jobId(url: string): number | null {
  const match = /\/offres-emploi\/(\d+)(?:\/|$)/.exec(url);
  return match ? Number(match[1]) : null;
}

export function htmlToText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script,style,noscript").remove();
  return clean($.root().text());
}

function parseJobPosting($: cheerio.CheerioAPI): Record<string, unknown> | null {
  const scripts = $('script[type="application/ld+json"]').map((_, el) => $(el).text()).get();
  for (const raw of scripts) {
    try {
      const data = JSON.parse(raw) as unknown;
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const record = item as Record<string, unknown>;
        if (record["@type"] === "JobPosting") return record;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export function parseSearchPage(html: string, finalUrl: string): { total: number; jobs: JobCard[] } {
  const $ = cheerio.load(html);
  const total = Number(/(\d+)\s+offres? d'emploi trouv/iu.exec(clean($("body").text()))?.[1] ?? 0);
  const jobs: JobCard[] = [];
  const seen = new Set<number>();
  $("article").each((_, element) => {
    const article = $(element);
    const link = article.find("h2 a").first().attr("href") ?? article.find('a[href*="/offres-emploi/"]').first().attr("href");
    const url = absolute(link, finalUrl);
    const id = url ? jobId(url) : null;
    if (!url || !id || seen.has(id)) return;
    const title = clean(article.find("h2").first().text());
    if (!title) return;
    const companyLink = article
      .find('a[href*="/entreprises/"]')
      .filter((_, el) => clean($(el).text()).length > 0)
      .first();
    const company = clean(companyLink.text()) || null;
    const text = clean(article.text());
    const locationMatch = /([A-Za-zÀ-ÿ' -]+),\s*([A-Za-zÀ-ÿ' -]+)/.exec(text);
    const location =
      clean(article.find("i.fa-map-marker-alt").parent().find("span").first().text()) ||
      (locationMatch ? clean(`${locationMatch[1]}, ${locationMatch[2]}`) : null);
    const date =
      clean(article.find("i.fa-clock").parent().find("span").first().text()) ||
      (/\b(\d{1,2}\s+[a-zéûôîà]+\s+20\d{2})\b/i.exec(text)?.[1] ?? null);
    const contract =
      clean(article.find("i.fa-briefcase").parent().text()) ||
      (/\b(CDI|CDD|Stage|Freelance|Temps partiel|Intérim)\b/i.exec(text)?.[1] ?? null);
    seen.add(id);
    jobs.push({
      id,
      title,
      url,
      company,
      company_url: absolute(companyLink.attr("href"), finalUrl),
      location,
      contract,
      summary: clean(article.find("div.mb-3 p").first().text()),
      date,
    });
  });
  return { total, jobs };
}

export function parseJobPage(html: string, finalUrl: string): JobDetail {
  const $ = cheerio.load(html);
  const data = parseJobPosting($);
  const id = jobId(finalUrl) ?? Number((/\/offres-emploi\/(\d+)/.exec(html) ?? [])[1] ?? 0);
  if (!id) throw new AppError("PARSE_FAILED", "Could not determine Keejob job ID.");
  const title = clean(String(data?.title ?? $("h1").first().text()));
  const company = clean(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.name ?? "")) || null;
  const companyUrl = absolute(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.sameAs ?? ""), finalUrl);
  const companyLogo = absolute(String((data?.hiringOrganization as Record<string, unknown> | undefined)?.logo ?? ""), finalUrl);
  const address = ((data?.jobLocation as Record<string, unknown> | undefined)?.address ?? {}) as Record<string, unknown>;
  const locationParts = [
    String(address.addressLocality ?? "").trim(),
    String(address.addressRegion ?? "").trim(),
    String(address.addressCountry && typeof address.addressCountry === "object"
      ? (address.addressCountry as Record<string, unknown>).name ?? ""
      : address.addressCountry ?? "").trim(),
  ].filter(Boolean);
  const descriptionHtml = String(data?.description ?? "");
  const descriptionText = htmlToText(descriptionHtml);
  const employment = data?.employmentType;
  const employmentType = Array.isArray(employment) ? employment.map(String) : employment ? [String(employment)] : [];
  const applyLink = $('a[href*="/postuler/"]').first().attr("href");
  // After a successful application Keejob removes the apply CTA and prints
  // "Vous avez déjà postulé". That is not a closed offer.
  const applied = /vous avez d\S*j\S* postul/i.test(clean($("body").text()));
  const closed =
    (!applyLink && !applied) ||
    /offre (clôturée|expirée)|candidatures? (closes|fermées)/i.test(clean($("body").text()));
  const favorited = /Enlever de mes favoris/i.test($("body").text());

  return {
    id,
    title,
    url: finalUrl,
    company,
    company_url: companyUrl,
    company_logo: companyLogo,
    location: locationParts.length ? locationParts.join(", ") : null,
    date_posted: data?.datePosted ? String(data.datePosted) : null,
    valid_through: data?.validThrough ? String(data.validThrough) : null,
    employment_type: employmentType,
    description_text: descriptionText,
    description_html: descriptionHtml,
    apply_url: absolute(applyLink, finalUrl),
    closed,
    applied,
    favorited,
  };
}

export function parseProfileSummary(html: string, finalUrl: string): ProfileSummary {
  const $ = cheerio.load(html);
  const body = clean($("body").text());
  const completion =
    Number(
      /Profil complété à\s*(\d+)\s*%/i.exec(body)?.[1] ??
      /(\d{1,3})\s*%/.exec(body)?.[1] ??
      0,
    ) || null;
  const content = clean($("#jobseeker-page-content").text()) || clean($("main").text());
  const editLinks: Record<string, string> = {};
  const recordIds: Record<string, Array<{ id: number; label: string }>> = {};
  $('a[href*="/jobseeker/profile/"]').each((_, el) => {
    const href = absolute($(el).attr("href"), finalUrl);
    const text = clean($(el).text());
    if (!href) return;
    const record = /\/jobseeker\/profile\/(studies-and-degrees|experiences|languages|skills)\/[a-z-]+\/(\d+)\//.exec(href);
    if (record) {
      const section = { "studies-and-degrees": "degree", experiences: "experience", languages: "language", skills: "skill" }[record[1] as string] as string;
      const list = (recordIds[section] ??= []);
      // Language rows have an icon-only edit link: take the label from the row that holds it ("Arabe Courant").
      let label = text.replace(/^Modifier\s*:?\s*/i, "");
      if (!label) {
        let row = $(el).parent();
        for (let depth = 0; depth < 3 && row.length > 0 && !clean(row.text()); depth += 1) row = row.parent();
        label = clean(row.text()).replace(/^Modifier\s*:?\s*/i, "").slice(0, 60);
      }
      if (!list.some((item) => item.id === Number(record[2]))) list.push({ id: Number(record[2]), label });
    }
    if (href.includes("/personal-informations/")) editLinks.personal = href;
    else if (href.includes("/professional-informations/")) editLinks.professional = href;
    else if (href.includes("/studies-and-degrees/")) editLinks.degrees = href;
    else if (href.includes("/experiences/")) editLinks.experiences = href;
    else if (href.includes("/languages/")) editLinks.languages = href;
    else if (href.includes("/skills/")) editLinks.skills = href;
    else if (href.includes("/further-informations/")) editLinks.further = href;
    else if (text.toLowerCase().includes("modifier")) editLinks.other = href;
  });
  return { completion, profile_text: content.slice(0, 12_000), edit_links: editLinks, record_ids: recordIds };
}

export function parseDocumentsPage(html: string, finalUrl: string): DocumentRecord[] {
  const $ = cheerio.load(html);
  const docs: DocumentRecord[] = [];
  $("li.jobseeker-list-item").each((_, element) => {
    const item = $(element);
    const title = clean(item.find("p.font-medium").first().text());
    const meta = clean(item.find("p.text-sm").first().text());
    const editLink = item.find('a[href*="/jobseeker/documents/other/"]').first().attr("href");
    const idMatch = /\/jobseeker\/documents\/other\/(\d+)\//.exec(editLink ?? "");
    if (!title || !idMatch) return;
    const download = item.find('a[href*="/media/"]').first().attr("href");
    const mainButton = item.find('button[hx-post*="/main-cv/"]');
    docs.push({
      id: Number(idMatch[1]),
      title,
      type: clean(meta.split("·")[0]) || "PDF",
      size: /([\d.,]+\s*(?:Ko|Mo|Kio|Mio))/i.exec(meta)?.[1] ?? null,
      updated: /Mis à jour le\s*([0-9/]+)/i.exec(meta)?.[1] ?? null,
      visibility: /(Publique|Privé)/i.exec(meta)?.[1] ?? null,
      views: Number(/(\d+)\s*vue/i.exec(meta)?.[1] ?? 0) || null,
      url: absolute(download, finalUrl),
      edit_url: absolute(editLink, finalUrl),
      main_cv: mainButton.length === 0 || /est-principal|disabled/i.test(mainButton.attr("class") ?? ""),
    });
  });
  return docs;
}

export function parseCoverLettersPage(html: string, finalUrl: string): CoverLetterRecord[] {
  const $ = cheerio.load(html);
  const letters: CoverLetterRecord[] = [];
  $("li.jobseeker-list-item").each((_, element) => {
    const item = $(element);
    const title = clean(item.find("p.font-medium").first().text());
    const editLink = item.find('a[href*="/jobseeker/documents/cover-letters/"]').first().attr("href");
    const idMatch = /\/jobseeker\/documents\/cover-letters\/(\d+)\//.exec(editLink ?? "");
    if (!title || !idMatch) return;
    letters.push({
      id: Number(idMatch[1]),
      title,
      url: absolute(editLink, finalUrl),
      updated: /Mis à jour le\s*([0-9/]+)/i.exec(clean(item.text()))?.[1] ?? null,
    });
  });
  return letters;
}

export function parseApplicationsPage(html: string, finalUrl: string): ApplicationRecord[] {
  const $ = cheerio.load(html);
  const apps: ApplicationRecord[] = [];
  $("li.jobseeker-list-item").each((_, element) => {
    const item = $(element);
    const link = item.find('a[href*="/jobseeker/applications/"]').first().attr("href");
    const idMatch = /\/jobseeker\/applications\/(\d+)\//.exec(link ?? "");
    if (!idMatch) return;
    const title = clean(item.find("p.font-medium").first().text());
    const text = clean(item.text());
    const dateMatch = /\b(\d{2}\/\d{2}\/\d{4})\b/.exec(text);
    const statusMatch = /(En attente|Acceptée|Refusée|Nouveau|Disqualifié)/i.exec(text);
    const company = clean(title ? text.replace(title, "").split("·")[0] : "") || null;
    apps.push({
      id: Number(idMatch[1]),
      title,
      company,
      date: dateMatch?.[1] ?? null,
      status: statusMatch?.[1] ?? null,
      url: absolute(link, finalUrl) ?? "",
      closed: /Offre clôturée/i.test(text),
    });
  });
  return apps;
}
