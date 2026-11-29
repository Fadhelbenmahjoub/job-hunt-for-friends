#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getPayPreference, getSiteInfo, searchJobs } from "./client/indeed.js";

const INSTRUCTIONS = [
  "Indeed MCP exposes job search, job detail, pay preference and account reads",
  "through the already-verified controlled Chrome session.",
  "apply_job drives Indeed smart apply: it fills from `answers`, stops on unanswered required questions, reports employer-site jobs as external, and refuses to start while onboarding is unfinished.",
].join(" ");

async function health(): Promise<void> {
  const [site, pay, jobs] = await Promise.all([
    getSiteInfo(),
    getPayPreference(),
    searchJobs("software engineer", "Tunisia", 3),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      { ok: true, ...site, pay: { minimum_pay: pay.minimum_pay, pay_period: pay.pay_period }, sample: jobs.jobs },
      null,
      2,
    )}\n`,
  );
}

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    await health();
    return;
  }
  const server = new McpServer({ name: SERVER.name, version: SERVER.version }, { instructions: INSTRUCTIONS });
  registerAllTools(server);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`[${SERVER.name}] v${SERVER.version} ready on stdio\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`[${SERVER.name}] fatal: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exit(1);
});
