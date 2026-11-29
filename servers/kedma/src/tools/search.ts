import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { fetchAllSummaries, fetchFeed } from "../client/feed.js";
import { searchHtml } from "../client/search.js";
import { htmlItemToCard, toCard } from "../domain/normalize.js";
import { enrichDeadlines } from "../domain/enrich.js";
import { isJobType, resolveCategory } from "../domain/taxonomy.js";
import { normalizeTunisDateInput, parseDate } from "../domain/dates.js";
import { containsNormalized } from "../domain/text.js";
import { AppError } from "../util/errors.js";
import { clampInt, filterByStatus, paginate, runTool, sortCards } from "./helpers.js";

const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, "Use ISO date (YYYY-MM-DD or full ISO 8601)");

function dateMs(value: string | null | undefined): number | null {
  const parsed = parseDate(value);
  return parsed ? parsed.getTime() : null;
}

export function registerSearchTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search Kedma.TN jobs",
      description:
        "Search Kedma.TN concours and job offers by keyword, category, deadline status and date. " +
        "By default searches titles via Blogger feeds; set deep=true to search full post text via the site search.",
      inputSchema: {
        query: z.string().min(1).optional().describe("Arabic or French keywords."),
        category: z.string().optional().describe("Category label or alias."),
        status: z
          .enum(["any", "open", "closing_soon", "closed", "unknown"])
          .default("any"),
        posted_since: dateInput.optional(),
        posted_before: dateInput.optional(),
        deadline_before: dateInput.optional(),
        limit: z.number().int().min(1).max(50).default(10),
        page: z.number().int().min(1).default(1),
        order: z.enum(["newest", "oldest", "deadline"]).default("newest"),
        deep: z.boolean().default(false).describe("Full-text search (slower, scrapes /search)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const query = args.query?.trim();
        const category = resolveCategory(args.category);
        if (!query && !category) {
          throw new AppError("INVALID_INPUT", "Provide `query` and/or `category`.");
        }
        const limit = clampInt(args.limit, 1, 50);
        const page = clampInt(args.page, 1, 200);
        const since = normalizeTunisDateInput(args.posted_since, "start");
        const until = normalizeTunisDateInput(args.posted_before, "end");
        const before = normalizeTunisDateInput(args.deadline_before, "end");
        const warnings: string[] = [];

        if (args.deep) {
          if (!query) {
            throw new AppError("INVALID_INPUT", "`deep` search requires a `query`.");
          }
          if (category) {
            warnings.push("Category filtering is not applied to deep full-text search results.");
          }
          const pagesNeeded = Math.ceil((page * limit) / LIMITS.htmlSearchPageSize);
          const search = await searchHtml(query, { maxPages: Math.min(10, pagesNeeded + 1) });
          let cards = search.items.map((item) => htmlItemToCard(item));
          if (since) {
            const sinceMs = dateMs(since);
            if (sinceMs !== null) {
              cards = cards.filter((card) => {
                const published = dateMs(card.published);
                return published === null || published >= sinceMs;
              });
            }
          }
          if (until) {
            const untilMs = dateMs(until);
            if (untilMs !== null) {
              cards = cards.filter((card) => {
                const published = dateMs(card.published);
                return published === null || published <= untilMs;
              });
            }
          }
          if (args.deadline_before) {
            const beforeMs = dateMs(before);
            if (beforeMs !== null) {
              cards = cards.filter((card) => {
                const deadline = dateMs(card.deadline?.iso);
                return deadline !== null && deadline <= beforeMs;
              });
            }
          }
          if (args.status !== "any") {
            cards = filterByStatus(cards, args.status);
            warnings.push("Deep search deadlines come from titles only; some may be unknown.");
          }
          const sorted = sortCards(cards, args.order);
          const results = paginate(sorted, page, limit);
          return {
            ok: true,
            count: results.length,
            total_known: null,
            page,
            next_page: search.nextCursor ? page + 1 : null,
            next_cursor: search.nextCursor,
            pages_fetched: search.pagesFetched,
            results,
            warnings,
          };
        }

        const simple = args.status === "any" && args.order === "newest" && !args.deadline_before;
        if (simple) {
          const feed = await fetchFeed({
            mode: "summary",
            label: category,
            q: query,
            maxResults: limit,
            startIndex: (page - 1) * limit + 1,
            orderBy: "published",
            publishedMin: since,
            publishedMax: until,
          });
          const results = feed.entries.map((entry) => toCard(entry));
          return {
            ok: true,
            count: results.length,
            total_known: query ? null : feed.total,
            page,
            next_page: feed.entries.length === limit ? page + 1 : null,
            results,
            warnings,
          };
        }

        const snapshot = await fetchAllSummaries();
        warnings.push(...snapshot.errors);
        let cards = snapshot.entries.map((entry) => toCard(entry));
        if (category) {
          cards = cards.filter((card) => card.categories.includes(category));
        }
        if (query) {
          cards = cards.filter(
            (card) =>
              containsNormalized(card.title, query) ||
              containsNormalized(card.summary, query) ||
              card.categories.some((label) => containsNormalized(label, query)),
          );
        }
        if (since) {
          const sinceMs = dateMs(since);
          if (sinceMs !== null) {
            cards = cards.filter((card) => {
              const published = dateMs(card.published);
              return published !== null && published >= sinceMs;
            });
          }
        }
        if (until) {
          const untilMs = dateMs(until);
          if (untilMs !== null) {
            cards = cards.filter((card) => {
              const published = dateMs(card.published);
              return published !== null && published <= untilMs;
            });
          }
        }
        if (args.deadline_before) {
          const beforeMs = dateMs(before);
          if (beforeMs !== null) {
            cards = cards.filter((card) => {
              const deadline = dateMs(card.deadline?.iso);
              return deadline !== null && deadline <= beforeMs;
            });
          }
        }
        if (args.status !== "any") {
          const enrichTargets = cards
            .filter((card) => isJobType(card.type) && card.id && !card.deadline)
            .slice(0, LIMITS.maxEnrichPosts);
          const enriched = await enrichDeadlines(enrichTargets, LIMITS.maxEnrichPosts);
          if (enriched.checked > 0) {
            warnings.push(
              `Checked ${enriched.checked} post bodies for structured deadlines (found ${enriched.found}).`,
            );
          }
          cards = filterByStatus(cards, args.status);
        }

        const sorted = sortCards(cards, args.order);
        const results = paginate(sorted, page, limit);
        return {
          ok: true,
          count: results.length,
          total_known: sorted.length,
          page,
          next_page: page * limit < sorted.length ? page + 1 : null,
          results,
          warnings,
        };
      }),
  );

  server.registerTool(
    "search_full_text",
    {
      title: "Full-text search on Kedma.TN",
      description:
        "Search the body text of Kedma.TN posts (not just titles) using the site's HTML search. " +
        "Use for requirements, degrees, ministry names or phrases that may appear only in the body.",
      inputSchema: {
        query: z.string().min(1),
        limit: z.number().int().min(1).max(50).default(10),
        page: z.number().int().min(1).default(1),
        max_pages: z.number().int().min(1).max(10).default(3),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const query = args.query.trim();
        const limit = clampInt(args.limit, 1, 50);
        const page = clampInt(args.page, 1, 200);
        const maxPages = clampInt(args.max_pages, 1, 10);
        const pagesNeeded = Math.ceil((page * limit) / LIMITS.htmlSearchPageSize);
        const search = await searchHtml(query, {
          maxPages: Math.min(10, Math.max(maxPages, pagesNeeded)),
        });
        const cards = search.items.map((item) => htmlItemToCard(item));
        const results = paginate(cards, page, limit);
        return {
          ok: true,
          count: results.length,
          total_known: null,
          page,
          next_page: search.nextCursor ? page + 1 : null,
          next_cursor: search.nextCursor,
          pages_fetched: search.pagesFetched,
          results,
          warnings: [] as string[],
        };
      }),
  );
}
