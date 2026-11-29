import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  extractPostIdFromHtml,
  fetchPostComments,
  fetchPostPageHtml,
} from "../client/feed.js";
import { htmlToText, truncate } from "../domain/text.js";
import { AppError } from "../util/errors.js";
import { clampInt, runTool } from "./helpers.js";

export function registerContentTools(server: McpServer): void {
  server.registerTool(
    "get_comments",
    {
      title: "Get Kedma.TN post comments",
      description: "Fetch comments for one Kedma.TN post by post ID or URL.",
      inputSchema: {
        post_id: z.string().regex(/^\d{6,}$/).optional(),
        url: z.string().url().optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.post_id && !args.url) {
          throw new AppError("INVALID_INPUT", "Provide either `post_id` or `url`.");
        }
        let postId = args.post_id ?? null;
        if (!postId && args.url) {
          const html = await fetchPostPageHtml(args.url);
          postId = extractPostIdFromHtml(html);
          if (!postId) {
            throw new AppError("PARSE_FAILED", "Could not extract a post ID from the provided URL.");
          }
        }
        const limit = clampInt(args.limit, 1, 50);
        const comments = await fetchPostComments(postId as string, limit);
        return {
          ok: true,
          post_id: postId,
          url: args.url ?? null,
          count: comments.length,
          comments: comments.map((comment) => ({
            id: comment.id,
            author: comment.author,
            published: comment.published,
            text: truncate(htmlToText(comment.text), 2000),
            url: comment.url,
          })),
          warnings: [] as string[],
        };
      }),
  );
}
