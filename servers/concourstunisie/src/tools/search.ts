import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { queryJobs } from "./jobs.js";
import { clampInt, runTool } from "./helpers.js";

const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, "Use ISO date (YYYY-MM-DD or full ISO 8601)");

export function registerSearchTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search Concours Tunisie announcements",
      description:
        "Full-text search over title, excerpt and body of Tunisian concours and recruitment posts. " +
        "Arabic works best (e.g. إعلامية, مهندس, مناظرة, انتداب); French and English also match. " +
        "Filter by category, publication date, deadline status and order.",
      inputSchema: {
        query: z.string().min(1).describe("Arabic, French or English keywords."),
        category: z.string().optional().describe("Category name, slug or ID."),
        status: z.enum(["any", "open", "closing_soon", "closed", "unknown"]).default("any"),
        order: z.enum(["newest", "oldest", "deadline"]).default("newest"),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(10),
        page: z.number().int().min(1).max(LIMITS.maxPage).default(1),
        posted_since: dateInput.optional(),
        posted_before: dateInput.optional(),
        deadline_before: dateInput.optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () =>
        queryJobs({
          search: args.query.trim(),
          category: args.category,
          status: args.status,
          order: args.order,
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
          page: clampInt(args.page, 1, LIMITS.maxPage),
          posted_since: args.posted_since,
          posted_before: args.posted_before,
          deadline_before: args.deadline_before,
        }),
      ),
  );

  server.registerTool(
    "search_full_text",
    {
      title: "Full-text search Concours Tunisie",
      description:
        "Search the full body text of announcements (including requirements and application details).",
      inputSchema: {
        query: z.string().min(1),
        category: z.string().optional(),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(10),
        page: z.number().int().min(1).max(LIMITS.maxPage).default(1),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () =>
        queryJobs({
          search: args.query.trim(),
          category: args.category,
          status: "any",
          order: "newest",
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
          page: clampInt(args.page, 1, LIMITS.maxPage),
        }),
      ),
  );
}
