import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getCv, getCvAttachment, listApplications } from "../client/bayt.js";
import { runTool } from "./helpers.js";

export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "get_account",
    {
      title: "Get Bayt CV and applications",
      description: "Return the authenticated Bayt CV summary, completion score, missing items and recent applications.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        // Both reads drive the same Chrome tab. Running them in parallel made one
        // navigate while the other read, producing "page.content: page is navigating"
        // (2026-11-23). Browser-driven reads are always sequential.
        const cv = await getCv();
        const applications = await listApplications();
        return { ok: true, cv, applications_total: applications.length, recent_applications: applications.slice(0, 10) };
      }),
  );

  server.registerTool(
    "get_cv",
    {
      title: "Get Bayt CV",
      description: "Return the current Bayt CV data, score, target job, skills, languages and missing sections.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, cv: await getCv() })),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List Bayt applications",
      description: "Return applications submitted from the Bayt account.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const applications = await listApplications();
        return { ok: true, total: applications.length, applications };
      }),
  );

  server.registerTool(
    "get_cv_attachment",
    {
      title: "Verify the attached Bayt CV",
      description:
        "Report the attached CV filename, compare it with the local PDF, and return the local SHA-256 so a receipt can prove which file was submitted.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, ...(await getCvAttachment()) })),
  );
}
