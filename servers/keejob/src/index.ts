#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getAccount, getSiteInfo, searchJobs } from "./client/keejob.js";

const INSTRUCTIONS = [
  "Keejob MCP exposes authenticated Tunisian job search, profile/CV editing and direct applications.",
  "Use search_jobs/get_job for listings, get_form/update_profile for profile and CV sections,",
  "list_documents/upload_document/set_main_cv for CV files, create_cover_letter for letters,",
  "apply_job to submit a real application, and get_account/list_applications for tracking.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const [site, account, latest] = await Promise.all([
    getSiteInfo(),
    getAccount(),
    searchJobs({ page: 1, limit: 3 }),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        total_jobs: site.total_jobs,
        logged_in: site.logged_in,
        profile_completion: account.profile.completion,
        documents: account.documents.length,
        cover_letters: account.cover_letters.length,
        applications_total: account.applications.length,
        latest: latest.jobs,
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
