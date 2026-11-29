#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { fetchFeed } from "./client/feed.js";
import { toCard } from "./domain/normalize.js";

const INSTRUCTIONS = [
  "Kedma.TN MCP exposes Tunisian public-sector concours (مناظرات) and job offers.",
  "Use search_jobs for keyword/title search, search_full_text for body-text search,",
  "get_job for a full announcement, and upcoming_deadlines for registration deadlines.",
  "Categories: concours, emploi, stage, results, abroad, news.",
  "All data is read-only from https://www.kedma.tn.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const feed = await fetchFeed({ mode: "summary", maxResults: 3 });
  const latest = feed.entries.map((entry) => toCard(entry));
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        total_posts: feed.total,
        latest,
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
