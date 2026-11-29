#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getProfile, getSiteInfo, listApplications, searchJobs } from "./client/tanit.js";

const INSTRUCTIONS = [
  "TanitJobs MCP exposes authenticated Tunisian job search and direct applications.",
  "Use search_jobs for listings, get_job for full descriptions, get_apply_form to review the prefilled form,",
  "apply_job to submit a real application, list_applications to track status, and get_account for the CV/profile.",
  "All data is read from https://www.tanitjobs.com using the session cookies in the configured cookie file.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const [site, profile, applications, latest] = await Promise.all([
    getSiteInfo(),
    getProfile(),
    listApplications(),
    searchJobs({ page: 1, limit: 3 }),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        total_jobs: site.total_jobs,
        logged_in: site.logged_in,
        profile,
        applications_total: applications.total,
        latest: latest.cards,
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
