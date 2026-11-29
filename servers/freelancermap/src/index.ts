#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { getAccount, searchProjects } from "./client/freelancermap.js";
import { registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "freelancermap MCP: search international freelance and contract projects, read details, manage the watchlist,",
  "read and answer recruiter messages, and apply with a cover letter.",
  "Use search_projects then get_project; write the cover letter from the candidate profile (hub server) and the project description;",
  "call apply_project as a dry run first, show the letter to the human, and submit only after approval.",
  "The free plan has a small monthly application quota: check get_site_info before applying.",
].join(" ");

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    const [account, latest] = await Promise.all([getAccount(), searchProjects({ page: 1 })]);
    process.stdout.write(`${JSON.stringify({ ok: true, site: SITE.origin, account, total_projects: latest.total }, null, 2)}\n`);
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
