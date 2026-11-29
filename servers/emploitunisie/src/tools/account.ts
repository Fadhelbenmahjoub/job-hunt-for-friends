import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { COOKIE_FILE, RECEIPT_DIR } from "../config.js";
import { getSessionInfo, listApplications, readProfileFacts } from "../client/emploitunisie.js";
import { runTool } from "./helpers.js";

export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "get_session",
    {
      title: "Get Emploi Tunisie session",
      description:
        "Report whether the controlled browser is signed in to emploitunisie.com, plus the cookie file and remediation step.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, ...(await getSessionInfo()) })),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get the candidate profile used for applications",
      description:
        "Return the profile fields the MCP fills into application forms (name, email, phone, city, birth date), read from the private applicant profile.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      runTool(async () => {
        const facts = readProfileFacts();
        return {
          ok: Boolean(facts),
          profile: facts,
          cookie_file: COOKIE_FILE,
          receipt_dir: RECEIPT_DIR,
        };
      }),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List Emploi Tunisie applications",
      description:
        "Return the offers linked from the signed-in candidate area. Requires a valid session; returns SESSION_EXPIRED with remediation otherwise.",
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
