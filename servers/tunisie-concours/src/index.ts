#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { loadCards } from "./tools/helpers.js";

const INSTRUCTIONS = [
  "Tunisie Concours MCP exposes open Tunisian public-sector concours from tunisie-concours.tn.",
  "Use list_jobs with filters (level, sector, employer, governorate, deadline status), search_jobs,",
  "get_job for the official notice link and text, and upcoming_deadlines for the next N days.",
  "All data is read-only. Applications happen on the official portals linked from each concours.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const cards = await loadCards();
  process.stdout.write(
    `${JSON.stringify(
      { ok: true, site: SITE.origin, open_concours: cards.length, sample: cards.slice(0, 3).map((c) => ({ id: c.id, title: c.title, deadline: c.deadline, status: c.status })) },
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
  const server = new McpServer({ name: SERVER.name, version: SERVER.version }, { instructions: INSTRUCTIONS });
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