#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SERVER, SITE } from "./config.js";
import { registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "Emploi National (ANETI) MCP: the Tunisian national employment portal.",
  "The candidate space (inscription.emploi.nat.tn) keeps its JWT in the page's localStorage, so every call runs inside the signed-in controlled browser.",
  "get_site_info and get_profile are read-only. update_profile is a dry run by default; dry_run: false saves through the site's own form (its save runs an invisible captcha) and then reads the API back.",
  "The profile has no CV upload: it is built from sections (personal information, studies, languages, soft skills, trades).",
].join(" ");

async function main(): Promise<void> {
  if (process.argv.includes("--health")) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, site: SITE.origin, note: "browser-driven; run get_site_info for the live state" }, null, 2)}\n`,
    );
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
