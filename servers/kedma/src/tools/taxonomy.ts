import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fetchAllSummaries, fetchFeed } from "../client/feed.js";
import { CATEGORIES, resolveCategory } from "../domain/taxonomy.js";
import { clampInt, runTool } from "./helpers.js";

export function registerTaxonomyTools(server: McpServer): void {
  server.registerTool(
    "list_categories",
    {
      title: "List Kedma.TN categories",
      description:
        "Return Kedma.TN's curated category groups (Concours, Offres d'emploi, stage, results, abroad, news) " +
        "with exact post counts, plus the most used raw labels.",
      inputSchema: {
        include_counts: z
          .boolean()
          .default(true)
          .describe("Compute exact counts from the full corpus (slower on first call, cached)."),
        limit: z.number().int().min(1).max(200).default(60),
        min_count: z.number().int().min(1).max(1000).default(1),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const limit = clampInt(args.limit, 1, 200);
        const minCount = clampInt(args.min_count, 1, 1000);
        const warnings: string[] = [];
        let totalPosts = 0;
        let labels: string[] = [];
        let counts: Map<string, number> | null = null;

        if (args.include_counts) {
          const snapshot = await fetchAllSummaries();
          warnings.push(...snapshot.errors);
          totalPosts = snapshot.total;
          counts = new Map<string, number>();
          for (const entry of snapshot.entries) {
            const seen = new Set<string>();
            for (const category of entry.category ?? []) {
              const label = category.term ?? "";
              if (!label || seen.has(label)) {
                continue;
              }
              seen.add(label);
              counts.set(label, (counts.get(label) ?? 0) + 1);
            }
          }
          labels = [...counts.keys()];
        } else {
          const feed = await fetchFeed({ mode: "summary", maxResults: 1 });
          labels = feed.labels;
          totalPosts = feed.total ?? 0;
        }

        const curated = CATEGORIES.map((category) => ({
          key: category.key,
          label: category.label,
          description: category.description,
          type: category.type,
          count: counts ? counts.get(category.label) ?? 0 : null,
          aliases: category.aliases,
        }));

        const topLabels = counts
          ? [...counts.entries()]
              .filter(([, count]) => count >= minCount)
              .sort((left, right) => right[1] - left[1])
              .slice(0, limit)
              .map(([label, count]) => ({ label, count }))
          : labels.slice(0, limit).map((label) => ({ label, count: null }));

        return {
          ok: true,
          total_posts: totalPosts,
          total_labels: labels.length,
          curated,
          top_labels: topLabels,
          resolution_example: {
            input: "concours",
            resolved: resolveCategory("concours"),
          },
          warnings,
        };
      }),
  );
}
