#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { categoryMap, fetchPosts, fetchSiteInfo } from "./client/wp.js";
import { toCard } from "./domain/normalize.js";

const INSTRUCTIONS = [
  "Emploi Tunisie Travail MCP exposes Tunisian job offers, public-sector concours and recruitment news.",
  "Use list_jobs for browsing, search_jobs for full-text keyword search, get_job for a full announcement,",
  "list_categories to resolve category IDs/slugs, and upcoming_deadlines to find registration deadlines.",
  "All data is read-only from https://emploi-tunisie-travail.com via its WordPress REST API.",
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
