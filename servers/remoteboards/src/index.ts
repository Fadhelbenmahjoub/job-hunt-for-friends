#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fetchSources } from "./client/boards.js";
import { SERVER, SOURCE_NAMES } from "./config.js";
import { registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "Remote boards MCP: search remote jobs on Himalayas, Jobicy, Remote OK and Arbeitnow in one call, newest first.",
  "Read-only and login-free. By default it hides jobs whose country list excludes Tunisia (eligible_for_tunisia false).",
  "A posting is only a lead: open get_job and check the location rules in the text. apply_url is the board's listing page, so click its Apply button to reach the employer's own form (Himalayas shows a Cloudflare check the human must pass), then use the hub's external_apply on that URL (dry run first) and record it with record_application.",
].join(" ");

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    const { reports } = await fetchSources(SOURCE_NAMES, { query: "developer" });
    process.stdout.write(`${JSON.stringify({ ok: reports.some((report) => report.ok), sources: reports }, null, 2)}\n`);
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
