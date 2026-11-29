#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { listPlans } from "./client/ins.js";

const INSTRUCTIONS = [
  "INS MCP exposes the concours plans open on concours.ins.tn (Institut National de la Statistique).",
  "Use list_plans to see open plans and get_plan for details and the registration URL.",
  "Registration itself happens on the portal (multi-step form with email OTP) and is not automated here.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const plans = await listPlans();
  process.stdout.write(JSON.stringify({ ok: true, site: SITE.origin, plans: plans.length, list: plans }, null, 2) + "\n");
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