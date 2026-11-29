#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "Tunisie Freelance MCP: search the Tunisian freelance marketplace, read jobs, and send proposals.",
  "search_jobs and get_job need no login. get_account, list_applications, save_job and apply_job work through the signed-in controlled browser.",
  "Applying costs units and needs a cover letter, a rate and a delivery time that the human gave or approved.",
  "Call apply_job as a dry run first, show the letter and rate, and submit only after approval.",
].join(" ");

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    const response = await fetch(`${SITE.origin}/api/jobs?limit=1`);
    process.stdout.write(`${JSON.stringify({ ok: response.ok, site: SITE.origin, status: response.status }, null, 2)}\n`);
    return;
  }
  const server = new McpServer({ name: SERVER.name, version: SERVER.version }, { instructions: INSTRUCTIONS });
  registerAllTools(server);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`[${SERVER.name}] v${SERVER.version} ready on stdio\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[${SERVER.name}] fatal: ${message}\n`);
  process.exit(1);
});
