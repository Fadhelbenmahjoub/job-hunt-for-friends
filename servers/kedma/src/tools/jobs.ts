import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { fetchAllSummaries, fetchFeed, fetchPostById, fetchPostPageHtml, extractPostIdFromHtml, FeedEntry } from "../client/feed.js";
import { toCard, toDetail } from "../domain/normalize.js";
import { enrichDeadlines } from "../domain/enrich.js";
import { resolveCategory, isJobType } from "../domain/taxonomy.js";
import { normalizeTunisDateInput, parseDate } from "../domain/dates.js";
import { AppError } from "../util/errors.js";
import { runTool, sortCards, filterByStatus, paginate, clampInt } from "./helpers.js";

const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, "Use ISO date (YYYY-MM-DD or full ISO 8601)");

function dateMs(value: string | null | undefined): number | null {
  const parsed = parseDate(value);
  return parsed ? parsed.getTime() : null;
}

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "list_jobs",
    {
      title: "List Kedma.TN job posts",
      description:
        "Browse Kedma.TN job offers and public-sector concours by category, status and date. " +
        "Returns normalized job cards with canonical URL, labels, type, deadline and status.",
      inputSchema: {
        category: z
          .string()
          .optional()
          .describe("Category label or alias: concours, emploi, stage, results, abroad, news, or an exact Kedma label."),
        status: z
          .enum(["any", "open", "closing_soon", "closed", "unknown"])
          .default("any")
          .describe("Filter by registration deadline status."),
        order: z.enum(["newest", "oldest", "deadline"]).default("newest"),
        limit: z.number().int().min(1).max(50).default(20),
        page: z.number().int().min(1).default(1),
        posted_since: dateInput.optional().describe("Only posts published on or after this date."),
        posted_before: dateInput.optional().describe("Only posts published on or before this date."),
        deadline_before: dateInput.optional().describe("Only posts whose deadline is on or before this date."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const limit = clampInt(args.limit, 1, 50);
        const page = clampInt(args.page, 1, 10_000);
        const category = resolveCategory(args.category);
        const since = normalizeTunisDateInput(args.posted_since, "start");
        const until = normalizeTunisDateInput(args.posted_before, "end");
        const before = normalizeTunisDateInput(args.deadline_before, "end");
        const warnings: string[] = [];

        const simple = args.status === "any" && args.order === "newest" && !args.deadline_before;
        if (simple) {
          const feed = await fetchFeed({
            mode: "summary",
            label: category,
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
            total_known: feed.total,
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
    "latest_jobs",
    {
      title: "Latest Kedma.TN posts",
      description: "Return the newest Kedma.TN job posts, optionally filtered by category.",
      inputSchema: {
        category: z.string().optional(),
        limit: z.number().int().min(1).max(50).default(10),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const limit = clampInt(args.limit, 1, 50);
        const category = resolveCategory(args.category);
        const feed = await fetchFeed({
          mode: "summary",
          label: category,
          maxResults: limit,
          orderBy: "published",
        });
        const results = feed.entries.map((entry) => toCard(entry));
        return {
          ok: true,
          count: results.length,
          total_known: feed.total,
          page: 1,
          next_page: null,
          results,
          warnings: [] as string[],
        };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a full Kedma.TN job announcement",
      description:
        "Fetch one Kedma.TN post by URL or Blogger post ID. Returns full text, structured deadline, " +
        "images, attachments and application links.",
      inputSchema: {
        url: z.string().url().optional().describe("Canonical Kedma.TN post URL."),
        id: z.string().regex(/^\d{6,}$/).optional().describe("Blogger post ID."),
        include_html: z.boolean().default(false),
        max_content_chars: z.number().int().min(500).max(LIMITS.maxContentChars).default(LIMITS.defaultContentChars),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.id && !args.url) {
          throw new AppError("INVALID_INPUT", "Provide either `id` or `url`.");
        }

        let entry: FeedEntry;
        let resolvedId = args.id ?? null;

        if (args.id) {
          entry = await fetchPostById(args.id);
        } else {
          const url = args.url ?? "";
          const html = await fetchPostPageHtml(url);
          const pageId = extractPostIdFromHtml(html);
          if (!pageId) {
            throw new AppError("PARSE_FAILED", "Could not extract a post ID from the provided URL.");
          }
          resolvedId = pageId;
          entry = await fetchPostById(pageId);
        }

        const job = toDetail(entry, {
          includeHtml: args.include_html,
          maxContentChars: args.max_content_chars,
        });
        if (!job.url && args.url) {
          job.url = args.url;
        }
        return { ok: true, job, id: resolvedId ?? job.id };
      }),
  );
}
