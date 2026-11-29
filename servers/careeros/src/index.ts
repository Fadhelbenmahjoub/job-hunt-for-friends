#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { getAccount, registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "CareerOS MCP: search the university career platform's job board, read jobs, and keep its application tracker.",
  "CareerOS does not take applications itself. get_job returns an apply_url (employer page) or apply_email:",
  "apply there with the hub's external_apply (dry run first) or an approved email, then call mark_applied.",
  "It works through the signed-in controlled browser; if it reports SESSION_EXPIRED the human must sign in there.",
].join(" ");

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    process.stdout.write(`${JSON.stringify({ ok: true, site: SITE.origin, account: await getAccount() }, null, 2)}\n`);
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
