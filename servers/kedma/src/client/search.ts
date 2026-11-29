import { LIMITS, SITE, TTL } from "../config.js";
import { AppError } from "../util/errors.js";
import { TtlCache, sleep } from "../util/cache.js";
import { httpGet } from "./http.js";
import { decodeEntities, stripHtml, toAbsoluteUrl, upscaleBloggerImage } from "../domain/text.js";

export interface HtmlSearchItem {
  title: string;
  url: string;
  published: string | null;
  snippet: string;
  category: string | null;
  image: string | null;
}

export interface HtmlSearchResult {
  items: HtmlSearchItem[];
  nextCursor: string | null;
  pagesFetched: number;
  query: string;
}

const pageCache = new TtlCache<string>(100);

function buildSearchUrl(query: string, maxResults: number = LIMITS.htmlSearchPageSize): string {
  const params = new URLSearchParams();
  params.set("q", query);
  params.set("max-results", String(maxResults));
  return `${SITE.origin}/search?${params.toString()}`;
}

async function getSearchPage(url: string): Promise<string> {
  return pageCache.getOrSet(url, TTL.htmlSearch, async () => {
    const response = await httpGet(url);
    if (response.status === 404) {
      throw new AppError("NOT_FOUND", `Search page not found: ${url}`);
    }
    if (response.status === 429) {
      throw new AppError("RATE_LIMITED", "Kedma.TN rate-limited the search request");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new AppError("UPSTREAM_UNAVAILABLE", `Kedma.TN returned HTTP ${response.status}`);
    }
    return response.body;
  });
}

export function parseSearchHtml(html: string): HtmlSearchItem[] {
  const items: HtmlSearchItem[] = [];
  const articles = html.match(/<article\b[\s\S]*?<\/article>/gi) ?? [];

  for (const article of articles) {
    const titleBlock = /<h2[^>]*class=['"][^'"]*entry-title[^'"]*['"][^>]*>([\s\S]*?)<\/h2>/i.exec(article);
    if (!titleBlock) {
      continue;
    }
    const titleInner = titleBlock[1] ?? "";
    const hrefMatch = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i.exec(titleInner);
    const url = hrefMatch ? toAbsoluteUrl(hrefMatch[1] ?? "") : null;
    const title = stripHtml(titleInner);
    if (!url || !title) {
      continue;
    }

    const categoryMatch = /<span[^>]*class=['"][^'"]*entry-category[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i.exec(article);
    const timeMatch = /<time\b[^>]*\bdatetime\s*=\s*["']([^"']+)["']/i.exec(article);
    const excerptMatch = /<p[^>]*class=['"][^'"]*entry-excerpt[^'"]*['"][^>]*>([\s\S]*?)<\/p>/i.exec(article);
    const imageMatch = /\bdata-image\s*=\s*["']([^"']+)["']/i.exec(article);

    items.push({
      title,
      url,
      published: timeMatch?.[1] ?? null,
      snippet: excerptMatch ? stripHtml(excerptMatch[1] ?? "") : "",
      category: categoryMatch ? stripHtml(categoryMatch[1] ?? "") || null : null,
      image: imageMatch ? upscaleBloggerImage(imageMatch[1] ?? "", 320) : null,
    });
  }

  const unique = new Map<string, HtmlSearchItem>();
  for (const item of items) {
    if (!unique.has(item.url)) {
      unique.set(item.url, item);
    }
  }
  return [...unique.values()];
}

export function extractNextCursor(html: string): string | null {
  const match = /\bdata-load\s*=\s*["']([^"']+)["']/i.exec(html);
  if (!match?.[1]) {
    return null;
  }
  const decoded = decodeEntities(match[1]);
  try {
    const url = new URL(decoded, SITE.origin);
    if (!/(^|\.)kedma\.tn$/.test(url.hostname)) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export async function searchHtml(
  query: string,
  options: { maxPages?: number; pageSize?: number } = {},
): Promise<HtmlSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new AppError("INVALID_INPUT", "Query must not be empty");
  }

  const maxPages = Math.min(Math.max(options.maxPages ?? 3, 1), 10);
  let cursor: string | null = buildSearchUrl(trimmed, options.pageSize ?? LIMITS.htmlSearchPageSize);
  const collected: HtmlSearchItem[] = [];
  let pagesFetched = 0;

  while (cursor && pagesFetched < maxPages) {
    const html = await getSearchPage(cursor);
    pagesFetched += 1;
    collected.push(...parseSearchHtml(html));
    const next = extractNextCursor(html);
    if (!next || next === cursor) {
      cursor = null;
      break;
    }
    cursor = next;
    if (pagesFetched < maxPages) {
      await sleep(100);
    }
  }

  const unique = new Map<string, HtmlSearchItem>();
  for (const item of collected) {
    if (!unique.has(item.url)) {
      unique.set(item.url, item);
    }
  }

  return {
    items: [...unique.values()],
    nextCursor: cursor,
    pagesFetched,
    query: trimmed,
  };
}
