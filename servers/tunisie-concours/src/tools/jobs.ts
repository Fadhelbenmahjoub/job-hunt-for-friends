import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getPage } from "../client/http.js";
import { LIMITS, SITE } from "../config.js";
import { parseDetail } from "../domain/parse.js";
import { filterCards, loadCards, paginate } from "./helpers.js";

function reply(payload: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }] };
}

export function registerJobTools(server: McpServer): void {
  server.tool(
    "list_jobs",
    "Browse open Tunisian public concours with filters for keyword, level, sector, employer, governorate and deadline status.",
    {
      query: z.string().optional().describe("Keyword in title or employer"),
      level: z.string().optional().describe("Level code from list_niveaux, e.g. ingenieur"),
      sector: z.string().optional().describe("Sector code, e.g. public"),
      employer: z.string().optional().describe("Employer name exactly as in list_employers"),
      governorate: z.string().optional().describe("Governorate code from list_gouvernorats"),
      status: z.enum(["open", "closing_soon", "closed", "unknown"]).optional().describe("Deadline status"),
      limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize).describe("Page size"),
      page: z.number().int().min(1).default(1).describe("Page number"),
      lang: z.enum(["fr", "ar"]).default("fr").describe("Site language"),
    },
    async (args) => {
      const cards = filterCards(await loadCards(args.lang), args);
      const p = paginate(cards, args.limit, args.page);
      return reply({ ok: true, ...p });
    },
  );

  server.tool(
    "latest_jobs",
    "List the newest concours by publication date.",
    {
      limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize).describe("Page size"),
      lang: z.enum(["fr", "ar"]).default("fr").describe("Site language"),
    },
    async (args) => {
      const cards = (await loadCards(args.lang))
        .slice()
        .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''));
      return reply({ ok: true, ...paginate(cards, args.limit, 1) });
    },
  );

  server.tool(
    "search_jobs",
    "Search concours by keyword across titles, employers and official text snippets.",
    {
      query: z.string().min(1).describe("Search term"),
      limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize).describe("Page size"),
      lang: z.enum(["fr", "ar"]).default("fr").describe("Site language"),
    },
    async (args) => {
      const cards = filterCards(await loadCards(args.lang), { query: args.query });
      return reply({ ok: true, ...paginate(cards, args.limit, 1) });
    },
  );

  server.tool(
    "get_job",
    "Fetch one concours in full: extracted deadline, level, sector, official notice URL and the official notice text.",
    { url: z.string().optional().describe("Concours detail URL"), id: z.string().optional().describe("Concours slug id"), lang: z.enum(["fr", "ar"]).default("fr") },
    async (args) => {
      if (!args.url && !args.id) {
        return reply({ ok: false, error: { code: "INVALID_INPUT", message: "Provide url or id." } });
      }
      const cards = await loadCards(args.lang);
      const path = args.url
        ? (args.url.startsWith(SITE.origin) ? args.url.slice(SITE.origin.length) : args.url)
        : `/${args.lang}/concours/${args.id}/`;
      const fallback = cards.find((c) => c.url === args.url || c.id === args.id);
      const res = await getPage(path.startsWith('/') ? path : `/${path}`, args.lang);
      const detail = parseDetail(res.body, fallback);
      if (!detail) return reply({ ok: false, error: { code: "PARSE_FAILED", message: "Could not parse the concours detail page." } });
      return reply({ ok: true, job: detail });
    },
  );

  server.tool(
    "upcoming_deadlines",
    "List concours whose extracted deadline falls within the next N days.",
    {
      days: z.number().int().min(1).max(365).default(60).describe("Look-ahead window in days"),
      limit: z.number().int().min(1).max(LIMITS.maxDeadlinePosts).default(50),
      lang: z.enum(["fr", "ar"]).default("fr"),
    },
    async (args) => {
      const cards = (await loadCards(args.lang))
        .filter((c) => c.days_remaining !== null && c.days_remaining >= 0 && c.days_remaining <= args.days)
        .sort((a, b) => (a.days_remaining ?? 1e9) - (b.days_remaining ?? 1e9));
      return reply({ ok: true, ...paginate(cards, args.limit, 1) });
    },
  );
}
