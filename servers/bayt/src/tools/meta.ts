import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BROWSER, PATHS, RECEIPT_DIR, SITE } from "../config.js";
import { getSiteInfo } from "../client/bayt.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Bayt session info",
      description: "Return Bayt login state and CV reference from the controlled browser session.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const info = await getSiteInfo();
        return { ok: true, ...info, browser: BROWSER.url, receipt_dir: RECEIPT_DIR };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get Bayt MCP route map",
      description: "Return the Bayt routes and flows used by this MCP.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        browser: BROWSER.url,
        routes: {
          cv: PATHS.cv,
          applications: PATHS.applications,
          edit_form: PATHS.editForm,
          search: PATHS.search,
          apply: `${PATHS.apply}/{job_id}/?lang=en&jb_id={job_id}&BtnView=3`,
        },
        flows: [
          "CV edit forms are fetched from /ajax/profile/profile/get-edit-mode-forms/ inside the authenticated browser page.",
          "CV updates POST the returned form with submit=submit, myCv=1, modal=1.",
          "Easy Apply uses /en/job/apply/index/{id}/ with email, phone, CV select and consent checkboxes.",
        ],
        notes: [
          "Bayt is behind Cloudflare; the MCP drives the already-verified controlled Chrome session.",
          "No raw cookie handling is done by the MCP; the browser controller owns the session.",
        ],
      })),
  );
}
