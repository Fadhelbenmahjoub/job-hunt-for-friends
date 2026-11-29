import { BLOCKED_LINK_HOSTS, LIMITS } from "../config.js";
import { computeStatus, DeadlineStatus } from "./dates.js";
import {
  DeadlineInfo,
  extractDeadlineFromHtml,
  extractDeadlineFromTitle,
  extractPositions,
} from "./deadline.js";
import { detectType, JobType } from "./taxonomy.js";
import {
  Anchor,
  decodeEntities,
  extractAnchors,
  extractImages,
  htmlToText,
  stripHtml,
  toAbsoluteUrl,
  truncate,
  uniqueBy,
  upscaleBloggerImage,
} from "./text.js";
import { FeedEntry, extractPostId, extractPostUrl } from "../client/feed.js";
import { HtmlSearchItem } from "../client/search.js";

export interface DeadlineView {
  iso: string;
  label: string;
  source: "structured" | "title";
}

export interface JobCard {
  id: string | null;
  title: string;
  url: string;
  published: string | null;
  updated: string | null;
  categories: string[];
  type: JobType;
  summary: string;
  thumbnail: string | null;
  comments: number;
  deadline: DeadlineView | null;
  deadline_label: string | null;
  status: DeadlineStatus;
  days_remaining: number | null;
  positions: number | null;
}

export interface Attachment {
  url: string;
  label: string;
  type: string;
}

export interface JobDetail extends JobCard {
  content_text: string;
  content_chars: number;
  content_truncated: boolean;
  content_html?: string;
  images: string[];
  attachments: Attachment[];
  apply_links: Anchor[];
  author: string | null;
  comment_count: number;
}

export interface DetailOptions {
  includeHtml?: boolean;
  maxContentChars?: number;
}

function toDeadlineView(deadline: DeadlineInfo | null): DeadlineView | null {
  if (!deadline) {
    return null;
  }
  return { iso: deadline.iso, label: deadline.label, source: deadline.source };
}

function parseCommentCount(entry: FeedEntry): number {
  const value = Number.parseInt(entry["thr$total"]?.$t ?? "0", 10);
  return Number.isFinite(value) ? value : 0;
}

export function toCard(entry: FeedEntry, deadlineOverride?: DeadlineInfo | null): JobCard {
  const title = decodeEntities(entry.title?.$t ?? "").trim();
  const categories = (entry.category ?? []).map((category) => category.term ?? "").filter(Boolean);
  const type = detectType(categories, title);
  const titleDeadline = extractDeadlineFromTitle(title);
  const deadline = deadlineOverride !== undefined ? deadlineOverride : titleDeadline;
  const statusInfo = computeStatus(deadline?.iso);
  const summarySource = entry.summary?.$t ?? entry.content?.$t ?? "";
  const url = extractPostUrl(entry) ?? "";
  const thumbnail = entry["media$thumbnail"]?.url ?? null;

  return {
    id: extractPostId(entry),
    title,
    url,
    published: entry.published?.$t ?? null,
    updated: entry.updated?.$t ?? null,
    categories,
    type,
    summary: truncate(stripHtml(summarySource), 320),
    thumbnail: thumbnail ? upscaleBloggerImage(thumbnail, 320) : null,
    comments: parseCommentCount(entry),
    deadline: toDeadlineView(deadline),
    deadline_label: deadline?.label ?? null,
    status: statusInfo.status,
    days_remaining: statusInfo.daysRemaining,
    positions: extractPositions(title),
  };
}

export function cleanContentHtml(input: string): string {
  if (!input) {
    return "";
  }
  let html = input
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const footerIndex = html.indexOf("blogger-post-footer");
  if (footerIndex > -1) {
    const start = html.lastIndexOf("<div", footerIndex);
    if (start > -1) {
      html = html.slice(0, start);
    }
  }
  return html.trim();
}

function isAttachment(url: string, label: string): boolean {
  if (/\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z)(?:[?#]|$)/i.test(url)) {
    return true;
  }
  return /(pdf|word|excel|تحميل|télécharger|telecharger)/i.test(label) && /\.(pdf|docx?|xlsx?|zip)$/i.test(url);
}

function isUsefulExternalLink(url: string, label: string): boolean {
  if (!label || label.length < 2) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if ((BLOCKED_LINK_HOSTS as readonly string[]).includes(host)) {
    return false;
  }
  if (host.endsWith(".blogspot.com") || host.endsWith(".googleusercontent.com")) {
    return false;
  }
  if (/\.(jpe?g|png|gif|webp|svg|ico)(?:[?#]|$)/i.test(parsed.pathname)) {
    return false;
  }
  return true;
}

function attachmentType(url: string): string {
  const match = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z)(?:[?#]|$)/i.exec(url);
  return match?.[1]?.toLowerCase() ?? "file";
}

export function toDetail(entry: FeedEntry, options: DetailOptions = {}): JobDetail {
  const title = decodeEntities(entry.title?.$t ?? "").trim();
  const contentHtml = cleanContentHtml(entry.content?.$t ?? "");
  const structuredDeadline = extractDeadlineFromHtml(contentHtml);
  const card = toCard(entry, structuredDeadline ?? undefined);

  const anchors = extractAnchors(contentHtml);
  const attachments: Attachment[] = [];
  const applyLinks: Anchor[] = [];

  for (const anchor of anchors) {
    if (isAttachment(anchor.url, anchor.label)) {
      attachments.push({
        url: anchor.url,
        label: anchor.label || anchor.url,
        type: attachmentType(anchor.url),
      });
      continue;
    }
    if (isUsefulExternalLink(anchor.url, anchor.label)) {
      applyLinks.push(anchor);
    }
  }

  const images = extractImages(contentHtml)
    .map((url) => upscaleBloggerImage(url, 800))
    .slice(0, 20);

  const maxChars = Math.min(
    Math.max(options.maxContentChars ?? LIMITS.defaultContentChars, 500),
    LIMITS.maxContentChars,
  );
  const fullText = htmlToText(contentHtml);
  const contentText = truncate(fullText, maxChars);

  const detail: JobDetail = {
    ...card,
    content_text: contentText,
    content_chars: fullText.length,
    content_truncated: fullText.length > maxChars,
    images,
    attachments: uniqueBy(attachments, (item) => item.url).slice(0, LIMITS.maxAttachments),
    apply_links: uniqueBy(applyLinks, (item) => item.url).slice(0, LIMITS.maxApplyLinks),
    author: entry.author?.[0]?.name?.$t ?? null,
    comment_count: parseCommentCount(entry),
  };

  if (options.includeHtml) {
    detail.content_html = contentHtml;
  }

  return detail;
}

export function htmlItemToCard(item: HtmlSearchItem): JobCard {
  const categories = item.category ? [item.category] : [];
  const type = detectType(categories, item.title);
  const deadline = extractDeadlineFromTitle(item.title);
  const statusInfo = computeStatus(deadline?.iso);

  return {
    id: null,
    title: item.title,
    url: item.url,
    published: item.published,
    updated: null,
    categories,
    type,
    summary: item.snippet,
    thumbnail: item.image ? toAbsoluteUrl(item.image) : null,
    comments: 0,
    deadline: toDeadlineView(deadline),
    deadline_label: deadline?.label ?? null,
    status: statusInfo.status,
    days_remaining: statusInfo.daysRemaining,
    positions: extractPositions(item.title),
  };
}
