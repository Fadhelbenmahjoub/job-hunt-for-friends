import { BLOCKED_LINK_HOSTS, LIMITS } from "../config.js";
import { computeStatus, DeadlineStatus, extractDeadline } from "./deadline.js";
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
} from "./html.js";
import type { WpPost, WpTerm } from "../client/wp.js";

export interface CategoryRef {
  id: number;
  name: string;
  slug: string;
}

export interface DeadlineView {
  iso: string;
  label: string;
  source: "title" | "excerpt" | "content";
}

export interface JobCard {
  id: number;
  title: string;
  url: string;
  slug: string;
  published: string;
  updated: string;
  categories: CategoryRef[];
  category_names: string[];
  tags: string[];
  summary: string;
  thumbnail: string | null;
  author: string | null;
  deadline: DeadlineView | null;
  deadline_label: string | null;
  status: DeadlineStatus;
  days_remaining: number | null;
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
}

export interface DetailOptions {
  includeHtml?: boolean;
  maxContentChars?: number;
}

function toCategoryRefs(ids: number[] | undefined, categories: Map<number, WpTerm>): CategoryRef[] {
  const refs: CategoryRef[] = [];
  for (const id of ids ?? []) {
    const term = categories.get(id);
    if (term) refs.push({ id: term.id, name: term.name, slug: term.slug });
  }
  return refs;
}

function embeddedTags(post: WpPost): string[] {
  const terms = post._embedded?.["wp:term"];
  if (!terms) return [];
  return terms
    .flat()
    .filter((term) => term.taxonomy === "post_tag")
    .map((term) => term.name)
    .filter(Boolean);
}

function featuredImage(post: WpPost): string | null {
  const media = post._embedded?.["wp:featuredmedia"]?.[0];
  if (!media) return null;
  return (
    media.media_details?.sizes?.medium_large?.source_url ??
    media.media_details?.sizes?.large?.source_url ??
    media.source_url ??
    null
  );
}

function authorName(post: WpPost): string | null {
  return post._embedded?.author?.[0]?.name ?? null;
}

function toDeadlineView(deadline: ReturnType<typeof extractDeadline>): DeadlineView | null {
  if (!deadline) return null;
  return { iso: deadline.iso, label: deadline.label, source: deadline.source };
}

export function toCard(post: WpPost, categories: Map<number, WpTerm>): JobCard {
  const title = stripHtml(post.title?.rendered ?? "");
  const summary = truncate(stripHtml(post.excerpt?.rendered ?? ""), 360);
  const categoryRefs = toCategoryRefs(post.categories, categories);
  const deadline = extractDeadline({ title, excerpt: summary });
  const status = computeStatus(deadline?.iso);

  return {
    id: post.id,
    title,
    url: post.link,
    slug: post.slug,
    published: post.date,
    updated: post.modified,
    categories: categoryRefs,
    category_names: categoryRefs.map((category) => category.name),
    tags: embeddedTags(post),
    summary,
    thumbnail: featuredImage(post),
    author: authorName(post),
    deadline: toDeadlineView(deadline),
    deadline_label: deadline?.label ?? null,
    status: status.status,
    days_remaining: status.daysRemaining,
  };
}

function isAttachment(url: string, label: string): boolean {
  if (/\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z)(?:[?#]|$)/i.test(url)) return true;
  return /(pdf|word|excel|تحميل|télécharger|telecharger|استمارة)/i.test(label) &&
    /\.(pdf|docx?|xlsx?|zip)$/i.test(url);
}

function attachmentType(url: string): string {
  return /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase() ?? "file";
}

function isUsefulExternalLink(url: string, label: string): boolean {
  if (!label || label.length < 2) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if ((BLOCKED_LINK_HOSTS as readonly string[]).includes(host)) return false;
  if (host.endsWith(".emploi-tunisie-travail.com")) return false;
  if (/\.(jpe?g|png|gif|webp|svg|ico)(?:[?#]|$)/i.test(parsed.pathname)) return false;
  return true;
}

export function toDetail(
  post: WpPost,
  categories: Map<number, WpTerm>,
  options: DetailOptions = {},
): JobDetail {
  const contentHtml = post.content?.rendered ?? "";
  const contentText = htmlToText(contentHtml);
  const title = stripHtml(post.title?.rendered ?? "");
  const summary = truncate(stripHtml(post.excerpt?.rendered ?? ""), 360);
  const deadline = extractDeadline({ title, excerpt: summary, content: contentText });
  const status = computeStatus(deadline?.iso);
  const categoryRefs = toCategoryRefs(post.categories, categories);

  const anchors = extractAnchors(contentHtml, post.link);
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

  const maxChars = Math.min(
    Math.max(options.maxContentChars ?? LIMITS.defaultContentChars, 500),
    LIMITS.maxContentChars,
  );
  const content = truncate(contentText, maxChars);

  const detail: JobDetail = {
    id: post.id,
    title,
    url: post.link,
    slug: post.slug,
    published: post.date,
    updated: post.modified,
    categories: categoryRefs,
    category_names: categoryRefs.map((category) => category.name),
    tags: embeddedTags(post),
    summary,
    thumbnail: featuredImage(post),
    author: authorName(post),
    deadline: toDeadlineView(deadline),
    deadline_label: deadline?.label ?? null,
    status: status.status,
    days_remaining: status.daysRemaining,
    content_text: content,
    content_chars: contentText.length,
    content_truncated: contentText.length > maxChars,
    images: uniqueBy(
      extractImages(contentHtml, post.link).map((url) => toAbsoluteUrl(url, post.link)),
      (url) => url,
    ).slice(0, LIMITS.maxImages),
    attachments: uniqueBy(attachments, (item) => item.url).slice(0, LIMITS.maxAttachments),
    apply_links: uniqueBy(applyLinks, (item) => item.url).slice(0, LIMITS.maxApplyLinks),
  };

  if (options.includeHtml) {
    detail.content_html = contentHtml;
  }
  return detail;
}

export function postTitle(post: WpPost): string {
  return decodeEntities(post.title?.rendered ?? "");
}
