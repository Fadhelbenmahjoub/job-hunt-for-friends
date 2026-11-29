import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { EXCLUDE_CATEGORY_IDS, LIMITS, TTL } from "../config.js";
import { categoryMap, fetchPosts, resolveCategory, type WpPost } from "../client/wp.js";
import { computeStatus, extractDeadline } from "../domain/deadline.js";
import { htmlToText } from "../domain/html.js";
import { toCard, type JobCard } from "../domain/normalize.js";
import { AppError } from "../util/errors.js";
import { TtlCache } from "../util/cache.js";
import { clampInt, runTool } from "./helpers.js";

const DEADLINE_SEARCH_TERMS = ["آخر أجل", "أخر أجل", "آخر آجال", "date limite"] as const;
const cache = new TtlCache<JobCard[]>(20);

function withDeadline(card: JobCard, deadline: ReturnType<typeof extractDeadline>): JobCard {
  const status = computeStatus(deadline?.iso);
  return {
    ...card,
    deadline: deadline
      ? { iso: deadline.iso, label: deadline.label, source: deadline.source }
      : null,
    deadline_label: deadline?.label ?? null,
    status: status.status,
    days_remaining: status.daysRemaining,
  };
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function collectDeadlines(
  days: number,
  categoryInput: string | undefined,
  includeExpired: boolean,
): Promise<JobCard[]> {
  const category = await resolveCategory(categoryInput);
  if (categoryInput && !category) {
    throw new AppError("INVALID_INPUT", `Unknown category: ${categoryInput}`);
  }
  const key = `${days}|${category?.id ?? "all"}|${includeExpired ? 1 : 0}`;

  return cache.getOrSet(key, TTL.deadlines, async () => {
    const lists = await Promise.all(
      DEADLINE_SEARCH_TERMS.map((term) =>
        fetchPosts({
          page: 1,
          perPage: 100,
          search: term,
          categories: category ? [category.id] : undefined,
          categoriesExclude: category ? undefined : [...EXCLUDE_CATEGORY_IDS],
          includeContent: true,
          order: "desc",
        }),
      ),
    );

    const unique = new Map<number, WpPost>();
    for (const list of lists) {
      for (const post of list.items) unique.set(post.id, post);
    }
    const posts = [...unique.values()]
      .sort((left, right) => right.date.localeCompare(left.date))
      .slice(0, LIMITS.maxDeadlinePosts);

    const categories = await categoryMap();
    const now = new Date();
    const today = isoDay(now);
    const horizon = new Date(now);
    horizon.setUTCDate(horizon.getUTCDate() + days);
    const horizonIso = isoDay(horizon);
    const past = new Date(now);
    past.setUTCDate(past.getUTCDate() - 30);
    const pastIso = isoDay(past);

    const results: JobCard[] = [];
    for (const post of posts) {
      let card = toCard(post, categories);
      if (!card.deadline) {
        const content = htmlToText(post.content?.rendered ?? "");
        card = withDeadline(
          card,
          extractDeadline({ title: card.title, excerpt: card.summary, content }),
        );
      }
      if (!card.deadline) continue;
      const iso = card.deadline.iso;
      if (iso > horizonIso) continue;
      if (includeExpired) {
        if (iso < pastIso) continue;
      } else if (iso < today || card.status === "closed") {
        continue;
      }
      results.push(card);
    }

    results.sort((left, right) => {
      const leftIso = left.deadline?.iso ?? "9999-99-99";
      const rightIso = right.deadline?.iso ?? "9999-99-99";
      if (leftIso !== rightIso) return leftIso.localeCompare(rightIso);
      return right.published.localeCompare(left.published);
    });
    return results;
  });
}

export function registerDeadlineTools(server: McpServer): void {
  server.registerTool(
    "upcoming_deadlines",
    {
      title: "Upcoming job and concours deadlines",
      description:
        "Find announcements whose registration deadline falls within the next N days. " +
        "Deadlines are extracted from titles and bodies; always verify on the announcement.",
      inputSchema: {
        days: z.number().int().min(1).max(365).default(30),
        category: z.string().optional().describe("Category name, slug or ID."),
        limit: z.number().int().min(1).max(50).default(20),
        include_expired: z.boolean().default(false).describe("Include deadlines from the last 30 days."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const days = clampInt(args.days, 1, 365);
        const limit = clampInt(args.limit, 1, 50);
        const cards = await collectDeadlines(days, args.category, args.include_expired);
        const results = cards.slice(0, limit);
        return {
          ok: true,
          count: results.length,
          found: cards.length,
          scanned: LIMITS.maxDeadlinePosts,
          days,
          include_expired: args.include_expired,
          results,
          warnings: [
            "Deadlines are extracted heuristically from titles and body text; verify the official announcement.",
          ],
        };
      }),
  );
}
