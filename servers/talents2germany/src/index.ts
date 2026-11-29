#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";
import { getPage } from "./client/http.js";
import { isLoggedIn, parseCandidate } from "./domain/parse.js";

const INSTRUCTIONS = [
  "Talents2Germany MCP exposes the signed-in candidate profile from candidate.talents2germany.de.",
  "Use get_site_info to verify the session and get_profile to read the profile sections.",
  "The site is a Next.js app: profile data is server-rendered and this server parses it from the page.",
  "Job search/apply is currently unavailable on the account (Active Placement is disabled by the platform).",
].join(" ");

async function runHealthCheck(): Promise<void> {
  const res = await getPage("/profile");
  const candidate = parseCandidate(res.body);
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: res.status === 200 && candidate !== null,
        site: SITE.origin,
        signed_in: candidate !== null,
        account_id: candidate?.candidate_id ?? null,
        name: candidate?.name ?? null,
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