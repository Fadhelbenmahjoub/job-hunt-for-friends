import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { fetchAllSummaries } from "../client/feed.js";
import { toCard } from "../domain/normalize.js";
import { enrichDeadlines } from "../domain/enrich.js";
import { isJobType, resolveCategory } from "../domain/taxonomy.js";
import { parseDate } from "../domain/dates.js";
import { clampInt, runTool } from "./helpers.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export function registerDeadlineTools(server: McpServer): void {
  server.registerTool(
    "upcoming_deadlines",
    {
      title: "Upcoming Kedma.TN registration deadlines",
      description:
        "List Kedma.TN posts with registration deadlines inside a time window, sorted by deadline. " +
        "Deadlines come from the site's structured end-date when available, otherwise from the title.",
      inputSchema: {
        days: z.number().int().min(1).max(365).default(30).describe("Look-ahead window in days."),
        category: z.string().optional(),
        limit: z.number().int().min(1).max(50).default(20),
        include_expired: z
          .boolean()
          .default(false)
          .describe("Also include deadlines that passed within the last 30 days."),
        deep: z
          .boolean()
          .default(true)
          .describe("Fetch post bodies to read structured end-date attributes (slower, cached)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const days = clampInt(args.days, 1, 365);
        const limit = clampInt(args.limit, 1, 50);
        const category = resolveCategory(args.category);
        const warnings: string[] = [];

        const snapshot = await fetchAllSummaries();
        warnings.push(...snapshot.errors);
        let cards = snapshot.entries.map((entry) => toCard(entry));
        if (category) {
          cards = cards.filter((card) => card.categories.includes(category));
        }

        let enriched = { checked: 0, found: 0, errors: 0 };
        if (args.deep) {
          const targets = cards
            .filter((card) => isJobType(card.type) && card.id && !card.deadline)
            .slice(0, LIMITS.maxEnrichPosts);
          enriched = await enrichDeadlines(targets, LIMITS.maxEnrichPosts);
          if (enriched.checked > 0) {
            warnings.push(
              `Checked ${enriched.checked} recent post bodies for structured deadlines (found ${enriched.found}).`,
            );
          }
        }

        const now = Date.now();
        const windowEnd = now + days * DAY_MS;
        const expiredFloor = now - 30 * DAY_MS;

        const withDeadline = cards.filter((card) => card.deadline);
        const inWindow = withDeadline
          .filter((card) => {
            const deadline = parseDate(card.deadline?.iso);
            if (!deadline) {
              return false;
            }
            const time = deadline.getTime();
            if (time > windowEnd) {
              return false;
            }
            return args.include_expired ? time >= expiredFloor : time >= now;
          })
          .sort((left, right) => (left.deadline?.iso ?? "").localeCompare(right.deadline?.iso ?? ""));

        return {
          ok: true,
          count: Math.min(inWindow.length, limit),
          days,
          category: category ?? null,
          checked_posts: cards.length,
          with_deadline: withDeadline.length,
          unknown_deadline: cards.length - withDeadline.length,
          enriched,
          results: inWindow.slice(0, limit),
          warnings,
        };
      }),
  );
}
