import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import {
  extractPostReference,
  fetchPageById,
  fetchPageBySlug,
  fetchPages,
} from "../client/wp.js";
import { htmlToText, extractAnchors, extractImages, truncate } from "../domain/html.js";
import { AppError } from "../util/errors.js";
import { runTool } from "./helpers.js";

export function registerPageTools(server: McpServer): void {
  server.registerTool(
    "list_pages",
    {
      title: "List Emploi Tunisie Travail static pages",
      description: "List the site's WordPress pages (about, guides, legal pages).",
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
            id: page.id,
            title: htmlToText(page.title?.rendered ?? ""),
            slug: page.slug,
            url: page.link,
            modified: page.modified,
          })),
        };
      }),
  );

  server.registerTool(
    "get_page",
    {
      title: "Get an Emploi Tunisie Travail page",
      description: "Fetch a static WordPress page by ID, slug or URL.",
      inputSchema: {
        id: z.number().int().positive().optional(),
        slug: z.string().min(1).optional(),
        url: z.string().url().optional(),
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
        let page;
        if (args.id) {
          page = await fetchPageById(args.id);
        } else if (args.slug) {
          page = await fetchPageBySlug(args.slug);
        } else {
          const reference = extractPostReference(args.url!);
          if (!reference.id && !reference.slug) {
            throw new AppError("INVALID_INPUT", "Could not extract a page ID or slug from the URL.");
          }
          page = reference.id
            ? await fetchPageById(reference.id)
            : await fetchPageBySlug(reference.slug!);
        }
        const html = page.content?.rendered ?? "";
        const text = htmlToText(html);
        const maxChars = Math.min(
          Math.max(args.max_content_chars, 500),
          LIMITS.maxContentChars,
        );
        const result: Record<string, unknown> = {
          ok: true,
          page: {
            id: page.id,
            title: htmlToText(page.title?.rendered ?? ""),
            slug: page.slug,
            url: page.link,
            modified: page.modified,
            content_text: truncate(text, maxChars),
            content_chars: text.length,
            content_truncated: text.length > maxChars,
            images: extractImages(html, page.link).slice(0, LIMITS.maxImages),
            links: extractAnchors(html, page.link).slice(0, LIMITS.maxApplyLinks),
          },
        };
        if (args.include_html) {
          (result.page as Record<string, unknown>).content_html = html;
        }
        return result;
      }),
  );
}
