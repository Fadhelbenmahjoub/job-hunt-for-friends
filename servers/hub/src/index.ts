#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { receiptSummaryLine } from "job-application-core";
import { SERVER } from "./config.js";
import { collectApplications } from "./domain/applications.js";
import { runDoctor } from "./domain/health.js";
import { getProfile } from "./domain/profile.js";
import { getTracker } from "./domain/tracker.js";
import { registerAllTools } from "./tools/index.js";

const INSTRUCTIONS = [
  "Job-hunt hub: the local source of truth for the candidate's job search.",
  "Start with get_workspace_info, then doctor if a portal misbehaves.",
  "Use get_profile and list_documents to fill forms and pick attachments,",
  "find_application before every apply tool to avoid duplicates across portals,",
  "list_applications / application_stats / upcoming_deadlines to review progress,",
  "and record_application after an email, careers-page or public-sector application.",
  "This server never contacts a job site and never reveals cookie values or passwords.",
].join(" ");

function registerResources(server: McpServer): void {
  server.registerResource(
    "candidate-profile",
    "profile://candidate",
    { title: "Candidate profile", description: "Profile fields with identity numbers hidden.", mimeType: "application/json" },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(getProfile({}), null, 2) }],
    }),
  );
  server.registerResource(
    "application-tracker",
    "tracker://applications",
    { title: "Application tracker", description: "The hand-maintained tracker.", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: getTracker().content }] }),
  );
  server.registerResource(
    "latest-receipts",
    "receipts://latest",
    { title: "Latest applications", description: "The 25 most recent applications.", mimeType: "text/plain" },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/plain",
          text: collectApplications()
            .slice(0, 25)
            .map((record) =>
              receiptSummaryLine({
                written_at: record.applied_at,
                portal: record.portal,
                job: { company: record.company, title: record.title, id: record.job_id },
                application: { status: record.status },
              }),
            )
            .join("\n"),
        },
      ],
    }),
  );
}

async function main(): Promise<void> {
  if (process.argv.includes("--health") || process.argv.includes("--doctor")) {
    const report = await runDoctor();
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 1;
    return;
  }
  const server = new McpServer({ name: SERVER.name, version: SERVER.version }, { instructions: INSTRUCTIONS });
  registerAllTools(server);
  registerResources(server);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`[${SERVER.name}] v${SERVER.version} ready on stdio\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[${SERVER.name}] fatal: ${message}\n`);
  process.exit(1);
});
