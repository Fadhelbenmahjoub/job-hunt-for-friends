#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getProfile, getSiteInfo, searchJobs } from "./client/tunisiejob.js";

const INSTRUCTIONS = [
  "TunisieJob MCP exposes the Tunisian job board tunisiejob.tn: a mixed feed of TunisieJob-hosted offers",
  "(in-site apply form, id = 24-char hex) and aggregated offers proxied from tanitjobs.com, keejob.com and",
  "others (external apply). Use search_jobs to explore, get_job for full JobPosting data, get_apply_form to",
  "review the in-site form, apply_job to submit a real application, update_profile to complete the profile",
  "that generates the CV recruiters receive, and list_applications to track status.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const [site, search, profile] = await Promise.all([
    getSiteInfo(),
    searchJobs({ page: 1, limit: 3 }),
    getProfile().catch((error) => ({ error: error instanceof Error ? error.message : String(error) })),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        total_jobs: site.total_jobs,
        logged_in: site.logged_in,
        applications_total: site.applications_total,
        profile: "completion" in profile ? profile.completion : profile,
        latest: search.cards,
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
