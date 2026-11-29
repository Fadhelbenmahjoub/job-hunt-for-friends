import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fetchCategories, fetchTags, resolveCategory } from "../client/wp.js";
import { clampInt, runTool } from "./helpers.js";

export function registerTaxonomyTools(server: McpServer): void {
  server.registerTool(
    "list_categories",
    {
      title: "List Emploi Tunisie Travail categories",
      description:
        "List job categories with WordPress IDs, slugs and post counts. Use the slug or ID with list_jobs/search_jobs.",
      inputSchema: {
        query: z.string().optional().describe("Filter by category name or slug."),
        min_count: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(100).default(60),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const query = args.query?.toLowerCase().trim();
        let categories = await fetchCategories();
        if (args.min_count > 0) {
          categories = categories.filter((category) => category.count >= args.min_count);
        }
        if (query) {
          categories = categories.filter(
            (category) =>
              category.name.toLowerCase().includes(query) ||
              category.slug.toLowerCase().includes(query),
          );
        }
        const limited = categories.slice(0, clampInt(args.limit, 1, 100));
        return {
          ok: true,
          count: limited.length,
          total_known: categories.length,
          categories: limited.map((category) => ({
            id: category.id,
            name: category.name,
            slug: category.slug,
            count: category.count,
            parent: category.parent ?? 0,
          })),
        };
      }),
  );

  server.registerTool(
    "list_tags",
    {
      title: "List Emploi Tunisie Travail tags",
      description: "List the most-used WordPress tags.",
      inputSchema: {
        limit: z.number().int().min(1).max(100).default(50),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const tags = await fetchTags();
        const limited = tags.slice(0, clampInt(args.limit, 1, 100));
        return {
          ok: true,
          count: limited.length,
          total_known: tags.length,
          tags: limited.map((tag) => ({
            id: tag.id,
            name: tag.name,
            slug: tag.slug,
            count: tag.count,
          })),
        };
      }),
  );

  server.registerTool(
    "resolve_category",
    {
      title: "Resolve a category name to a WordPress term",
      description:
        "Resolve an Arabic/French/English category name, slug or alias to the exact WordPress category ID.",
      inputSchema: {
        query: z.string().min(1),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const category = await resolveCategory(args.query);
        return {
          ok: true,
          found: Boolean(category),
          query: args.query,
          category: category
            ? {
                id: category.id,
                name: category.name,
                slug: category.slug,
                count: category.count,
              }
            : null,
        };
      }),
  );
}
