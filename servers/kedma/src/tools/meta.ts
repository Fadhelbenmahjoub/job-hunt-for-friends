import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SITE, TTL } from "../config.js";
import {
  cacheStats,
  extractPostUrl,
  fetchCommentTotal,
  fetchFeed,
  fetchPages,
} from "../client/feed.js";
import { htmlToText, normalizeForMatch, stripHtml, truncate } from "../domain/text.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { clampInt, runTool } from "./helpers.js";

const metaCache = new TtlCache<number>(10);

function samePageUrl(left: string, right: string): boolean {
  try {
    const a = new URL(left);
    const b = new URL(right);
    const normalizeHost = (host: string) => host.replace(/^www\./i, "").toLowerCase();
    const normalizePath = (path: string) => decodeURIComponent(path).replace(/\/+$/, "");
    return normalizeHost(a.hostname) === normalizeHost(b.hostname) && normalizePath(a.pathname) === normalizePath(b.pathname);
  } catch {
    return false;
  }
}

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_blog_info",
    {
      title: "Kedma.TN blog overview",
      description:
        "Return Kedma.TN platform metadata: total posts, pages, labels, comments and the latest post.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const feed = await fetchFeed({ mode: "summary", maxResults: 1 });
        const pages = await fetchPages();
        const comments = await metaCache.getOrSet("commentTotal", TTL.blogInfo, fetchCommentTotal);
        const latest = feed.entries[0];
        return {
          ok: true,
          blog: {
            name: SITE.name,
            url: SITE.origin,
            blog_id: SITE.blogId,
            platform: "Blogger",
            locale: SITE.language,
            direction: "rtl",
            languages: ["ar", "fr"],
            contact: SITE.contact,
          },
          counts: {
            posts: feed.total,
            pages: pages.length,
            labels: feed.labels.length,
            comments,
          },
          latest_post: latest
            ? {
                title: stripHtml(latest.title?.$t ?? ""),
                url: extractPostUrl(latest),
                published: latest.published?.$t ?? null,
              }
            : null,
          cache: cacheStats(),
        };
      }),
  );

  server.registerTool(
    "list_pages",
    {
      title: "List Kedma.TN static pages",
      description: "List the static pages of Kedma.TN (FAQ, guides, useful links).",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const pages = await fetchPages();
        return {
          ok: true,
          count: pages.length,
          pages: pages.map((page) => ({
            title: stripHtml(page.title?.$t ?? ""),
            url: extractPostUrl(page),
            updated: page.updated?.$t ?? null,
            summary: truncate(stripHtml(page.summary?.$t ?? ""), 240),
          })),
        };
      }),
  );

  server.registerTool(
    "get_page",
    {
      title: "Read a Kedma.TN static page",
      description: "Read a Kedma.TN static page by URL or title (FAQ, registration guide, useful links).",
      inputSchema: {
        url: z.string().url().optional(),
        title: z.string().min(1).optional(),
        include_html: z.boolean().default(false),
        max_content_chars: z.number().int().min(500).max(30_000).default(12_000),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.url && !args.title) {
          throw new AppError("INVALID_INPUT", "Provide either `url` or `title`.");
        }
        const pages = await fetchPages();
        const titleQuery = args.title ? normalizeForMatch(args.title) : null;
        const page = pages.find((candidate) => {
          const url = extractPostUrl(candidate) ?? "";
          if (args.url && samePageUrl(url, args.url)) {
            return true;
          }
          if (titleQuery) {
            const candidateTitle = normalizeForMatch(stripHtml(candidate.title?.$t ?? ""));
            return candidateTitle.includes(titleQuery) || titleQuery.includes(candidateTitle);
          }
          return false;
        });

        if (!page) {
          throw new AppError("NOT_FOUND", "No matching Kedma.TN page found.");
        }

        const html = page.content?.$t ?? "";
        const maxChars = clampInt(args.max_content_chars, 500, 30_000);
        const fullText = htmlToText(html);
        return {
          ok: true,
          page: {
            title: stripHtml(page.title?.$t ?? ""),
            url: extractPostUrl(page),
            updated: page.updated?.$t ?? null,
            content_text: truncate(fullText, maxChars),
            content_chars: fullText.length,
            content_truncated: fullText.length > maxChars,
            ...(args.include_html ? { content_html: html } : {}),
          },
        };
      }),
  );
}
