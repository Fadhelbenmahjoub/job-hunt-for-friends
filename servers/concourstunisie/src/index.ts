#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { categoryMap, fetchPosts, fetchSiteInfo } from "./client/wp.js";
import { toCard } from "./domain/normalize.js";

const INSTRUCTIONS = [
  "Concours Tunisie MCP exposes Tunisian concours (مناظرات) and recruitment announcements from concourstunisie.com.",
  "Use list_jobs to browse the newest posts, search_jobs for a keyword search (Arabic or French), and get_job for",
  "one announcement in full: text, registration links, PDF notices and the extracted deadline.",
  "upcoming_deadlines lists only the announcements whose registration deadline falls in the next N days,",
  "and list_categories resolves category IDs and slugs. All data is read-only via the site's WordPress REST API.",
  "Titles and bodies are Arabic: search with Arabic words (e.g. إعلامية, مهندس, مناظرة) for the best recall.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const [info, list] = await Promise.all([
    fetchSiteInfo(),
    fetchPosts({ perPage: 3, order: "desc" }),
  ]);
  const categories = await categoryMap();
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        name: info.name,
        total_posts: info.totalPosts,
        total_categories: info.totalCategories,
        latest: list.items.map((post) => toCard(post, categories)),
      },
      null,
      2,
    )}\n`,
  );
}

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    await runHealthCheck();
    return;
  }

  const server = new McpServer(
    { name: SERVER.name, version: SERVER.version },
    { instructions: INSTRUCTIONS },
  );
  registerAllTools(server);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`[${SERVER.name}] v${SERVER.version} ready on stdio\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[${SERVER.name}] fatal: ${message}\n`);
  process.exit(1);
});
