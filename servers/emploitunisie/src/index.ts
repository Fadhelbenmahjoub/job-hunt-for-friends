#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getSessionInfo, searchJobs } from "./client/emploitunisie.js";

const INSTRUCTIONS = [
  "Emploi Tunisie MCP exposes emploitunisie.com job search, offer details, recruiter profiles and applications.",
  "Use search_jobs/get_job/get_company to research offers, get_apply_form to inspect a form,",
  "preview_application to fill it without submitting, and apply_job (confirm=true) to submit.",
  "It drives the verified controlled Chrome session because the site sits behind Cloudflare;",
  "if a challenge appears, solve it once in that window and retry.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const session = await getSessionInfo();
  const probe = await searchJobs("développeur", 0, 5);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        logged_in: session.logged_in,
        cookie_file_present: session.cookie_file_present,
        search_total: probe.total,
        sample_jobs: probe.jobs.map((job) => `${job.id} | ${job.title}`),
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
