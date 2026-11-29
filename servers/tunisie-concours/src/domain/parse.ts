import * as cheerio from "cheerio";
import { SITE } from "../config.js";
import { absoluteUrl, cleanText } from "./html.js";
import { computeStatus, extractDeadlineFromText } from "./deadline.js";
import type { DeadlineStatus } from "./deadline.js";

export interface ConcoursCard {
  id: string;
  title: string;
  employer: string | null;
  url: string;
  published: string | null;
  deadline: string | null;
  deadline_label: string | null;
  status: DeadlineStatus;
  days_remaining: number | null;
  level: string | null;
  sector: string | null;
  governorate: string | null;
  positions: number | null;
  badges: string[];
  source: string | null;
}

export interface ConcoursDetail extends ConcoursCard {
  description: string | null;
  official_text: string | null;
  apply_links: Array<{ url: string; label: string }>;
}

function textOf($: cheerio.CheerioAPI, el: cheerio.Cheerio<any>): string | null {
  const t = cleanText(el.text());
  return t || null;
}

function nearbyText($: cheerio.CheerioAPI, root: cheerio.Cheerio<any>, iconClass: string): string | null {
  const icon = root.find(`svg.${iconClass}`).first();
  if (!icon.length) return null;
  // On the live site the SVG sits inside the label span; if it is a sibling
  // instead, the parent is the whole card, so prefer the next element's text.
  const parentText = textOf($, icon.parent()) ?? '';
  const sibling = textOf($, icon.next());
  return sibling || parentText || null;
}

export function parseList(html: string): ConcoursCard[] {
  const $ = cheerio.load(html);
  const cards: ConcoursCard[] = [];
  $('article[data-concours]').each((_i, el) => {
    const card = $(el);
    const link = card.find('h2 a').first();
    const href = link.attr('href');
    const url = absoluteUrl(href, SITE.origin);
    if (!url) return;
    const title = textOf($, link) ?? '';
    if (!title) return;
    // The site exposes authoritative ISO dates as data attributes; prefer them
    // over the human-readable text (which splits the date into a <time> sibling).
    const dataDeadline = card.attr('data-deadline') || null;
    const deadlineText = nearbyText($, card, 'lucide-calendar-clock');
    const fromText = extractDeadlineFromText(`${deadlineText ?? ''} ${title}`, 'title');
    const deadlineIso = dataDeadline && /^\d{4}-\d{2}-\d{2}$/.test(dataDeadline)
      ? dataDeadline
      : fromText?.iso ?? null;
    const statusInfo = computeStatus(deadlineIso);
    const published = card.attr('data-posted')
      ?? card.find('time[datetime]').first().attr('datetime') ?? null;
    const positionsRaw = card.attr('data-positions');
    const positions = positionsRaw && Number(positionsRaw) > 0 ? Number(positionsRaw) : null;
    cards.push({
      id: href!.split('/').filter(Boolean).pop() ?? '',
      title,
      employer: textOf($, card.find('bdi').first()),
      url,
      published: published ? published.slice(0, 10) : null,
      deadline: deadlineIso,
      deadline_label: fromText?.label ?? (dataDeadline ? null : (deadlineText && /non précisée|not specified/i.test(deadlineText) ? null : deadlineText)),
      status: statusInfo.status,
      days_remaining: statusInfo.daysRemaining,
      level: card.attr('data-level') ?? null,
      sector: card.attr('data-sector') ?? null,
      governorate: card.attr('data-gov') || null,
      positions,
      badges: [...new Set(card.find('.badge').map((_j, b) => cleanText($(b).text())).get().filter(Boolean))],
      source: null,
    });
  });
  return cards;
}

export function parseDetail(html: string, fallback?: ConcoursCard): ConcoursDetail | null {
  const $ = cheerio.load(html);
  const main = $('main').first().length ? $('main').first() : $('body');
  const title = textOf($, main.find('h1').first()) ?? fallback?.title ?? null;
  if (!title) return null;

  // Deadline: look for a labelled line, else fall back to the whole text.
  const bodyText = cleanText(main.text());
  const labelled = bodyText.match(/Date limite\s*:\s*([^.]{2,80}?)(?=\s+(?:Consulter|Publi|Niveau|Secteur|Aucun|Mode|$))/i);
  const deadlineRaw = labelled ? labelled[1] : bodyText.slice(0, 3000);
  const deadline = extractDeadlineFromText(`${deadlineRaw} ${title}`, 'content');
  const statusInfo = computeStatus(deadline?.iso ?? null);

  const apply_links: Array<{ url: string; label: string }> = [];
  main.find('a[href]').each((_i, a) => {
    const label = cleanText($(a).text());
    const url = absoluteUrl($(a).attr('href'), SITE.origin);
    if (!url) return;
    if (!/concours\.gov\.tn|candidature|inscription|avis officiel|concours/i.test(label + url)) return;
    if (apply_links.some((x) => x.url === url)) return;
    apply_links.push({ url, label: label || 'Avis officiel' });
  });

  const officialTextMatch = bodyText.match(/Texte de l'avis officiel([\s\S]{0,12000}?)(?:Conditions|Comment postuler|À lire|$)/i);
  const publishedMatch = bodyText.match(/Publié le\s+(\d{1,2}\s+\w+\s+\d{4})/i);
  const timeAttr = main.find('time[datetime]').first().attr('datetime');

  const detail: ConcoursDetail = {
    id: fallback?.id ?? '',
    title,
    employer: fallback?.employer ?? null,
    url: fallback?.url ?? SITE.origin,
    published: timeAttr ? timeAttr.slice(0, 10) : (publishedMatch ? null : null),
    deadline: deadline?.iso ?? null,
    deadline_label: deadline?.label ?? (/Date limite non précisée/i.test(bodyText) ? null : null),
    status: statusInfo.status,
    days_remaining: statusInfo.daysRemaining,
    level: /Niveau\s+([^\s]+)/i.exec(bodyText)?.[1] ?? fallback?.level ?? null,
    sector: /Secteur\s+([^\s]+)/i.exec(bodyText)?.[1] ?? fallback?.sector ?? null,
    governorate: fallback?.governorate ?? null,
    positions: fallback?.positions ?? null,
    badges: fallback?.badges ?? [],
    source: apply_links.find((l) => /concours\.gov\.tn/.test(l.url))?.url ?? null,
    description: labelled ? cleanText(labelled[1]) : null,
    official_text: officialTextMatch ? cleanText(officialTextMatch[1]).slice(0, 20_000) : null,
    apply_links: apply_links.slice(0, 25),
  };
  return detail;
}
