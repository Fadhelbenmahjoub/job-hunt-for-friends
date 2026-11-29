#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getCv, getSiteInfo, listApplications } from "./client/bayt.js";

const INSTRUCTIONS = [
  "Bayt MCP exposes authenticated Bayt.com CV/profile editing and job applications.",
  "Use get_cv/get_account for the CV, get_cv_form/update_cv for sections,",
  "search_jobs/get_job for listings, get_apply_form/apply_job for Easy Apply, and list_applications for tracking.",
  "It drives the already-verified controlled Chrome session; Cloudflare must be solved manually in that window.",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const [site, cv, applications] = await Promise.all([getSiteInfo(), getCv(), listApplications()]);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        site: SITE.origin,
        logged_in: site.logged_in,
        cv_reference: site.cv_reference,
        completion: cv.completion,
        cv_score: cv.cv_score,
        applications_total: applications.length,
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
