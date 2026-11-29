import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getAccount, listApplications } from "../client/keejob.js";
import { runTool } from "./helpers.js";

export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "get_account",
    {
      title: "Get Keejob account, profile, CV and applications",
      description:
        "Return the authenticated Keejob profile summary, documents/CVs, cover letters and applications.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const account = await getAccount();
        return {
          ok: true,
          profile: account.profile,
          documents: account.documents,
          cover_letters: account.cover_letters,
          applications_total: account.applications.length,
          recent_applications: account.applications.slice(0, 10),
        };
      }),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List Keejob applications",
      description: "Return all applications submitted from this Keejob account.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const applications = await listApplications();
        return { ok: true, total: applications.length, applications };
      }),
  );
}
