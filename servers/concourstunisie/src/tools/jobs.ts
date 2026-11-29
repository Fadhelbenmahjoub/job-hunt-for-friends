import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { EXCLUDE_CATEGORY_IDS, LIMITS } from "../config.js";
import {
  categoryMap,
  fetchPostById,
  fetchPostBySlug,
  fetchPostByUrl,
  fetchPosts,
  resolveCategory,
} from "../client/wp.js";
import { computeStatus, extractDeadline } from "../domain/deadline.js";
import { htmlToText } from "../domain/html.js";
import { toCard, toDetail, type JobCard } from "../domain/normalize.js";
import { AppError } from "../util/errors.js";
import { clampInt, filterByStatus, runTool, sortCards } from "./helpers.js";

const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, "Use ISO date (YYYY-MM-DD or full ISO 8601)");

const statusInput = z.enum(["any", "open", "closing_soon", "closed", "unknown"]).default("any");
const orderInput = z.enum(["newest", "oldest", "deadline"]).default("newest");

function toWpDate(value: string | undefined, boundary: "start" | "end"): string | undefined {
  if (!value) return undefined;
  if (value.includes("T") || value.includes(" ")) return value;
  return `${value}T${boundary === "start" ? "00:00:00" : "23:59:59"}`;
}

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

export interface JobQueryArgs {
  category?: string;
  search?: string;
  status: "any" | "open" | "closing_soon" | "closed" | "unknown";
  order: "newest" | "oldest" | "deadline";
  limit: number;
  page: number;
  posted_since?: string;
  posted_before?: string;
  deadline_before?: string;
}

export async function queryJobs(args: JobQueryArgs): Promise<{
  ok: true;
  count: number;
  total: number;
  total_pages: number;
  page: number;
  next_page: number | null;
  category: { id: number; name: string; slug: string } | null;
  results: JobCard[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const category = await resolveCategory(args.category);
  if (args.category && !category) {
    throw new AppError("INVALID_INPUT", `Unknown category: ${args.category}`);
  }

  const limit = clampInt(args.limit, 1, LIMITS.maxPageSize);
  const page = clampInt(args.page, 1, LIMITS.maxPage);
  // Always ask for the body. Most of this site's deadlines sit in the text, not
  // the title, and without it every card would report status "unknown". It is
  // still a single request: `_fields` just makes the payload larger.
  const includeContent = true;
  const after = toWpDate(args.posted_since, "start");
  const before = toWpDate(args.posted_before, "end");
  const list = await fetchPosts({
    page,
    perPage: limit,
    search: args.search,
    categories: category ? [category.id] : undefined,
    categoriesExclude: category ? undefined : [...EXCLUDE_CATEGORY_IDS],
    after,
    before,
    order: args.order === "oldest" ? "asc" : "desc",
    orderby: "date",
    includeContent,
  });

  const categories = await categoryMap();
  let cards = list.items.map((post) => {
    const card = toCard(post, categories);
    if (card.deadline || !includeContent) return card;
    const content = htmlToText(post.content?.rendered ?? "");
    return withDeadline(
      card,
      extractDeadline({ title: card.title, excerpt: card.summary, content }),
    );
  });

  if (args.deadline_before) {
    cards = cards.filter((card) => card.deadline && card.deadline.iso <= args.deadline_before!);
  }
  if (args.status !== "any") {
    cards = filterByStatus(cards, args.status);
  }
  cards = sortCards(cards, args.order);

  return {
    ok: true,
    count: cards.length,
    total: list.total,
    total_pages: list.totalPages,
    page,
    next_page: page < list.totalPages ? page + 1 : null,
    category: category ? { id: category.id, name: category.name, slug: category.slug } : null,
    results: cards,
    warnings,
  };
}

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "list_jobs",
    {
      title: "List Concours Tunisie announcements",
      description:
        "Browse the newest Tunisian concours and recruitment announcements from concourstunisie.com. " +
        "Returns normalized cards with category, publication date, extracted deadline and status.",
      inputSchema: {
        category: z
          .string()
          .optional()
          .describe(
            "Category name, slug or ID. Use an Arabic name for the big groups " +
              "(مناظرات الوظيفة العمومية, مناظرات القطاع الخاص, نتائج المناظرات), " +
              "or resolve_category to turn a word into an ID.",
          ),
        search: z.string().optional().describe("Optional keyword search."),
        status: statusInput,
        order: orderInput,
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize),
        page: z.number().int().min(1).max(LIMITS.maxPage).default(1),
        posted_since: dateInput.optional().describe("Only posts published on or after this date."),
        posted_before: dateInput.optional().describe("Only posts published on or before this date."),
        deadline_before: dateInput.optional().describe("Only posts whose deadline is on/before this date."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () =>
        queryJobs({
          category: args.category,
          search: args.search,
          status: args.status,
          order: args.order,
          limit: args.limit,
          page: args.page,
          posted_since: args.posted_since,
          posted_before: args.posted_before,
          deadline_before: args.deadline_before,
        }),
      ),
  );

  server.registerTool(
    "latest_jobs",
    {
      title: "Latest Concours Tunisie announcements",
      description: "Return the newest job announcements, optionally filtered by category.",
      inputSchema: {
        category: z.string().optional(),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(10),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () =>
        queryJobs({
          category: args.category,
          status: "any",
          order: "newest",
          limit: args.limit,
          page: 1,
        }),
      ),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get one Concours Tunisie announcement",
      description:
        "Fetch one announcement by ID, slug or URL. Returns the full text, the extracted registration " +
        "deadline, categories, attachments (PDF notices) and the external registration links " +
        "(concours.gov.tn, ministry portals, bank portals).",
      inputSchema: {
        id: z.number().int().positive().optional().describe("WordPress post ID."),
        slug: z.string().min(1).optional().describe("WordPress post slug."),
        url: z.string().url().optional().describe("Canonical post URL."),
        include_html: z.boolean().default(false),
        max_content_chars: z
          .number()
          .int()
          .min(500)
          .max(LIMITS.maxContentChars)
          .default(LIMITS.defaultContentChars),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.id && !args.slug && !args.url) {
          throw new AppError("INVALID_INPUT", "Provide `id`, `slug` or `url`.");
        }
        const post = args.id
          ? await fetchPostById(args.id)
          : args.slug
            ? await fetchPostBySlug(args.slug)
            : await fetchPostByUrl(args.url!);
        const categories = await categoryMap();
        const job = toDetail(post, categories, {
          includeHtml: args.include_html,
          maxContentChars: args.max_content_chars,
        });
        return { ok: true, job };
      }),
  );
}
