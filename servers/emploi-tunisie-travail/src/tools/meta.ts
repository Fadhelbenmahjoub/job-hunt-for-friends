import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SITE } from "../config.js";
import { fetchSiteInfo } from "../client/wp.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Emploi Tunisie Travail site info",
      description:
        "Return the site metadata, WordPress REST namespaces, total posts and category count.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const info = await fetchSiteInfo();
        return {
          ok: true,
          site: {
            name: info.name,
            description: info.description,
            url: info.url,
            language: SITE.language,
          },
          wordpress: {
            api: SITE.api,
            namespaces: info.namespaces,
            total_posts: info.totalPosts,
            total_post_pages: info.totalPages,
            total_categories: info.totalCategories,
          },
        };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get the Emploi Tunisie Travail API map",
      description:
        "Return the WordPress REST endpoints and query parameters used by this MCP, plus usage limits.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        api_base: SITE.api,
        endpoints: {
          posts: "/wp-json/wp/v2/posts",
          post: "/wp-json/wp/v2/posts/{id}",
          categories: "/wp-json/wp/v2/categories",
          tags: "/wp-json/wp/v2/tags",
          pages: "/wp-json/wp/v2/pages",
          media: "/wp-json/wp/v2/media",
          search: "/wp-json/wp/v2/search",
        },
        post_query_parameters: [
          "page",
          "per_page (max 100)",
          "search (title, excerpt, content)",
          "categories",
          "categories_exclude",
          "tags",
          "after",
          "before",
          "order",
          "orderby",
          "slug",
          "include",
          "_fields",
          "_embed",
        ],
        notes: [
          "All endpoints are read-only.",
          "Total posts and pages are returned in X-WP-Total and X-WP-TotalPages headers.",
          "Deadline fields are extracted from title/excerpt/content; verify on the official post.",
        ],
      })),
  );
}
