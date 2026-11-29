import { LIMITS, SITE, TTL } from "../config.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { httpGet } from "./http.js";
import { extractDeadlineFromHtml } from "../domain/deadline.js";
import { mapWithConcurrency } from "../util/concurrency.js";

export interface RawText {
  $t?: string;
}

export interface FeedLink {
  rel?: string;
  href?: string;
  type?: string;
  title?: string;
}

export interface FeedEntry {
  id?: RawText;
  published?: RawText;
  updated?: RawText;
  category?: Array<{ term?: string }>;
  title?: RawText;
  content?: RawText;
  summary?: RawText;
  link?: FeedLink[];
  author?: Array<{ name?: RawText }>;
  "media$thumbnail"?: { url?: string; width?: string; height?: string };
  "thr$total"?: RawText;
}

interface RawFeed {
  feed?: {
    entry?: FeedEntry[] | FeedEntry;
    category?: Array<{ term?: string }>;
    updated?: RawText;
    "openSearch$totalResults"?: RawText;
    "openSearch$startIndex"?: RawText;
    "openSearch$itemsPerPage"?: RawText;
  };
  entry?: FeedEntry;
}

export interface FeedQuery {
  kind?: "posts" | "pages";
  mode?: "default" | "summary";
  label?: string;
  q?: string;
  maxResults?: number;
  startIndex?: number;
  orderBy?: "published" | "updated";
  publishedMin?: string;
  publishedMax?: string;
  updatedMin?: string;
  updatedMax?: string;
}

export interface FeedResult {
  entries: FeedEntry[];
  total: number | null;
  startIndex: number;
  labels: string[];
  url: string;
}

export interface CorpusSnapshot {
  entries: FeedEntry[];
  total: number;
  fetchedAt: string;
  errors: string[];
}

export interface CommentEntry {
  id: string;
  postId: string | null;
  author: string;
  published: string | null;
  updated: string | null;
  text: string;
  url: string | null;
}

const feedCache = new TtlCache<FeedResult>(300);
const postCache = new TtlCache<FeedEntry>(200);
const labelCountCache = new TtlCache<number>(100);
const pagesCache = new TtlCache<FeedEntry[]>(4);
const commentsCache = new TtlCache<CommentEntry[]>(100);
const postPageCache = new TtlCache<string>(100);
let corpusCache: { snapshot: CorpusSnapshot; expiresAt: number } | null = null;
let corpusInflight: Promise<CorpusSnapshot> | null = null;

export function buildFeedUrl(query: FeedQuery): string {
  const kind = query.kind ?? "posts";
  const mode = query.mode ?? "default";
  let base: string;
  if (kind === "pages") {
    base = `${SITE.origin}/feeds/pages/default`;
  } else {
    base = `${SITE.origin}/feeds/posts/${mode}`;
    if (query.label) {
      base += `/-/${encodeURIComponent(query.label)}`;
    }
  }

  const params = new URLSearchParams();
  params.set("alt", "json");
  params.set("max-results", String(Math.min(query.maxResults ?? LIMITS.feedPageSize, LIMITS.feedPageSize)));
  if (query.startIndex && query.startIndex > 1) {
    params.set("start-index", String(query.startIndex));
  }
  if (query.orderBy) {
    params.set("orderby", query.orderBy);
  }
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.publishedMin) {
    params.set("published-min", query.publishedMin);
  }
  if (query.publishedMax) {
    params.set("published-max", query.publishedMax);
  }
  if (query.updatedMin) {
    params.set("updated-min", query.updatedMin);
  }
  if (query.updatedMax) {
    params.set("updated-max", query.updatedMax);
  }
  params.set("redirect", "false");

  return `${base}?${params.toString()}`;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await httpGet(url, {
    accept: "application/json, text/javascript, */*; q=0.8",
  });
  if (response.status === 404) {
    throw new AppError("NOT_FOUND", `Kedma.TN returned 404 for ${url}`);
  }
  if (response.status === 429) {
    throw new AppError("RATE_LIMITED", `Kedma.TN rate-limited the request for ${url}`);
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `Kedma.TN returned HTTP ${response.status} for ${url}`);
  }
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new AppError("PARSE_FAILED", `Invalid JSON from ${url}`);
  }
}

function asEntries(entry: FeedEntry[] | FeedEntry | undefined): FeedEntry[] {
  if (!entry) {
    return [];
  }
  return Array.isArray(entry) ? entry : [entry];
}

function parseTotal(raw: RawText | undefined): number | null {
  const value = Number.parseInt(raw?.$t ?? "", 10);
  return Number.isFinite(value) ? value : null;
}

export function entryText(entry: FeedEntry): RawText | undefined {
  return entry.title;
}

export async function fetchFeed(query: FeedQuery, options: { force?: boolean } = {}): Promise<FeedResult> {
  const url = buildFeedUrl(query);
  if (!options.force) {
    const cached = feedCache.get(url);
    if (cached) {
      return cached;
    }
  }

  const loader = async (): Promise<FeedResult> => {
    const data = await getJson<RawFeed>(url);
    const feed = data.feed;
    if (!feed) {
      throw new AppError("PARSE_FAILED", `Missing feed object in ${url}`);
    }
    return {
      entries: asEntries(feed.entry),
      total: parseTotal(feed["openSearch$totalResults"]),
      startIndex: Number.parseInt(feed["openSearch$startIndex"]?.$t ?? "1", 10) || 1,
      labels: (feed.category ?? []).map((item) => item.term ?? "").filter(Boolean),
      url,
    };
  };

  if (options.force) {
    const result = await loader();
    feedCache.set(url, result, TTL.feed);
    return result;
  }
  return feedCache.getOrSet(url, TTL.feed, loader);
}

export async function fetchPostById(postId: string): Promise<FeedEntry> {
  const cleanId = postId.trim();
  if (!/^\d{6,}$/.test(cleanId)) {
    throw new AppError("INVALID_INPUT", `Invalid Blogger post ID: ${postId}`);
  }
  return postCache.getOrSet(cleanId, TTL.post, async () => {
    const url = `${SITE.origin}/feeds/posts/default/${cleanId}?alt=json`;
    const data = await getJson<RawFeed>(url);
    const entry = data.entry ?? asEntries(data.feed?.entry)[0];
    if (!entry) {
      throw new AppError("NOT_FOUND", `Post ${cleanId} was not found on Kedma.TN`);
    }
    return entry;
  });
}

export async function fetchLabelCount(label: string): Promise<number> {
  const clean = label.trim();
  if (!clean) {
    return 0;
  }
  return labelCountCache.getOrSet(clean, TTL.labelCount, async () => {
    const url = `${SITE.origin}/feeds/posts/summary/-/${encodeURIComponent(clean)}?alt=json&max-results=0`;
    const data = await getJson<RawFeed>(url);
    return parseTotal(data.feed?.["openSearch$totalResults"]) ?? 0;
  });
}

export async function fetchPages(): Promise<FeedEntry[]> {
  return pagesCache.getOrSet("pages", TTL.pages, async () => {
    const result = await fetchFeed({ kind: "pages", maxResults: 50 });
    return result.entries;
  });
}

export async function fetchAllSummaries(): Promise<CorpusSnapshot> {
  if (corpusCache && corpusCache.expiresAt > Date.now()) {
    return corpusCache.snapshot;
  }
  if (corpusInflight) {
    return corpusInflight;
  }
  corpusInflight = buildCorpusSnapshot();
  try {
    return await corpusInflight;
  } finally {
    corpusInflight = null;
  }
}

async function buildCorpusSnapshot(): Promise<CorpusSnapshot> {
  const first = await fetchFeed({ mode: "summary", maxResults: 1, startIndex: 1 });
  const total = first.total ?? 0;
  const entries: FeedEntry[] = [];
  const errors: string[] = [];

  if (total > 0) {
    const starts: number[] = [];
    for (let start = 1; start <= total; start += LIMITS.feedPageSize) {
      starts.push(start);
    }
    const pages = await mapWithConcurrency(starts, 4, async (start) => {
      try {
        return await fetchFeed({
          mode: "summary",
          maxResults: LIMITS.feedPageSize,
          startIndex: start,
        });
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        return null;
      }
    });
    for (const page of pages) {
      if (page && page.entries.length > 0) {
        entries.push(...page.entries);
      }
    }
  }

  const unique = new Map<string, FeedEntry>();
  for (const entry of entries) {
    const id = extractPostId(entry);
    if (id) {
      unique.set(id, entry);
    }
  }
  const sorted = [...unique.values()].sort((left, right) =>
    (right.published?.$t ?? "").localeCompare(left.published?.$t ?? ""),
  );

  const snapshot: CorpusSnapshot = {
    entries: sorted,
    total: total || sorted.length,
    fetchedAt: new Date().toISOString(),
    errors,
  };
  corpusCache = { snapshot, expiresAt: Date.now() + TTL.corpus };
  return snapshot;
}

export function extractPostId(entry: FeedEntry): string | null {
  const id = entry.id?.$t ?? "";
  const match = /post-(\d+)/.exec(id);
  return match?.[1] ?? null;
}

export function extractPostUrl(entry: FeedEntry): string | null {
  const alternate = entry.link?.find((link) => link.rel === "alternate" && link.href);
  return alternate?.href ?? null;
}

export async function fetchPostComments(postId: string, limit = 20): Promise<CommentEntry[]> {
  const cleanId = postId.trim();
  const key = `${cleanId}:${limit}`;
  return commentsCache.getOrSet(key, TTL.feed, async () => {
    const url = `${SITE.origin}/feeds/${encodeURIComponent(cleanId)}/comments/default?alt=json&max-results=${limit}`;
    const data = await getJson<RawFeed>(url);
    const entries = asEntries(data.feed?.entry);
    return entries.map((raw) => normalizeComment(raw, cleanId));
  });
}

export async function fetchCommentTotal(): Promise<number> {
  const url = `${SITE.origin}/feeds/comments/default?alt=json&max-results=1`;
  const data = await getJson<RawFeed>(url);
  return parseTotal(data.feed?.["openSearch$totalResults"]) ?? 0;
}

function normalizeComment(raw: FeedEntry, fallbackPostId: string | null): CommentEntry {
  const id = raw.id?.$t ?? "";
  const commentIdMatch = /post-(\d+)/.exec(id);
  const commentId = commentIdMatch?.[1] ?? id;
  const inReply = (raw as unknown as { "thr$in-reply-to"?: { href?: string } })["thr$in-reply-to"];
  const inReplyHref = inReply?.href ?? "";
  const postIdMatch = /\/feeds\/\d+\/(\d+)\/comments\//.exec(inReplyHref);
  const contentRaw = raw.content as unknown;
  let text = "";
  if (typeof contentRaw === "string") {
    text = contentRaw;
  } else if (contentRaw && typeof contentRaw === "object" && "$t" in contentRaw) {
    text = String((contentRaw as RawText).$t ?? "");
  }
  const alternate = raw.link?.find((link) => link.rel === "alternate" && link.href);
  return {
    id: commentId,
    postId: postIdMatch?.[1] ?? fallbackPostId,
    author: raw.author?.[0]?.name?.$t ?? "Anonymous",
    published: raw.published?.$t ?? null,
    updated: raw.updated?.$t ?? null,
    text,
    url: alternate?.href ?? null,
  };
}

export function extractPostIdFromHtml(html: string): string | null {
  const patterns = [
    /'postId':\s*'(\d{6,})'/,
    /"postId":\s*"?(\d{6,})"?/,
    /\/feeds\/(\d{6,})\/comments\/default/,
    /post-(\d{6,})/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

export async function fetchPostPageHtml(url: string): Promise<string> {
  const parsed = new URL(url);
  if (!/(^|\.)kedma\.tn$/.test(parsed.hostname)) {
    throw new AppError("INVALID_INPUT", "Only kedma.tn URLs are supported");
  }
  return postPageCache.getOrSet(parsed.toString(), TTL.post, async () => {
    const response = await httpGet(parsed.toString());
    if (response.status === 404) {
      throw new AppError("NOT_FOUND", `Post not found: ${url}`);
    }
    if (response.status === 429) {
      throw new AppError("RATE_LIMITED", "Kedma.TN rate-limited the request");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `Kedma.TN returned HTTP ${response.status} for ${url}`);
    }
    return response.body;
  });
}

export function clearFeedCache(): void {
  feedCache.clear();
  postCache.clear();
  labelCountCache.clear();
  pagesCache.clear();
  commentsCache.clear();
  postPageCache.clear();
  corpusCache = null;
  corpusInflight = null;
}

export function cacheStats(): Record<string, unknown> {
  return {
    feed: feedCache.stats(),
    post: postCache.stats(),
    labelCount: labelCountCache.stats(),
    pages: pagesCache.stats(),
    comments: commentsCache.stats(),
    postPage: postPageCache.stats(),
    corpus: corpusCache ? { total: corpusCache.snapshot.total, fetchedAt: corpusCache.snapshot.fetchedAt } : null,
  };
}

export async function fetchPostDeadlineFromContent(postId: string): Promise<ReturnType<typeof extractDeadlineFromHtml>> {
  const entry = await fetchPostById(postId);
  return extractDeadlineFromHtml(entry.content?.$t ?? "");
}
