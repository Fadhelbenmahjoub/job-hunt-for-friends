import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getProfile, listApplications } from "../client/tanit.js";
import { runTool } from "./helpers.js";

export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "get_account",
    {
      title: "Get TanitJobs account, CV and recent applications",
      description:
        "Verify the authenticated TanitJobs session and return profile data, CV/resume links, application count and recent applications.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const [profile, applications] = await Promise.all([getProfile(), listApplications()]);
        return {
          ok: true,
          profile,
          applications_total: applications.total,
          recent_applications: applications.applications.slice(0, 10),
        };
      }),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List TanitJobs applications",
      description: "Return all applications submitted from this TanitJobs account with status and dates.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const parsed = await listApplications();
        return {
          ok: true,
          total: parsed.total,
          count: parsed.applications.length,
          applications: parsed.applications,
        };
      }),
  );
}
