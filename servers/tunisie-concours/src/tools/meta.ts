import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SITE, SERVER } from "../config.js";
import { loadCards } from "./helpers.js";

function reply(payload: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }] };
}

export function registerMetaTools(server: McpServer): void {
  server.tool(
    "get_site_info",
    "Get site metadata and current concours counts from tunisie-concours.tn.",
    {},
    async () => {
      const cards = await loadCards("fr");
      return reply({
        ok: true,
        site: SITE.origin,
        name: SITE.name,
        description: SITE.description,
        server: SERVER.name,
        version: SERVER.version,
        open_concours: cards.length,
        sources: [...new Set(cards.map((c) => c.source).filter(Boolean))],
      });
    },
  );

  server.tool(
    "list_employers",
    "List employers currently having open concours, with counts.",
    {},
    async () => {
      const cards = await loadCards("fr");
      const counts = new Map<string, number>();
      for (const c of cards) if (c.employer) counts.set(c.employer, (counts.get(c.employer) ?? 0) + 1);
      const employers = [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return reply({ ok: true, count: employers.length, employers });
    },
  );

  server.tool(
    "list_niveaux",
    "List the level codes used by the site filters (e.g. ingenieur, bac).",
    {},
    async () => {
      const cards = await loadCards("fr");
      const levels = [...new Set(cards.map((c) => c.level).filter(Boolean))].sort();
      return reply({ ok: true, levels });
    },
  );

  server.tool(
    "list_gouvernorats",
    "List the governorate codes present on current concours.",
    {},
    async () => {
      const cards = await loadCards("fr");
      const governorates = [...new Set(cards.map((c) => c.governorate).filter(Boolean))].sort();
      return reply({ ok: true, governorates });
    },
  );
}
