import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { COOKIE_FILE, PATHS, RECEIPT_DIR, SITE } from "../config.js";
import { getSiteInfo } from "../client/tanit.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get TanitJobs session and site info",
      description: "Return TanitJobs site metadata, total open jobs and authentication state.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const info = await getSiteInfo();
        return {
          ok: true,
          ...info,
          cookie_file: COOKIE_FILE,
          receipt_dir: RECEIPT_DIR,
        };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get TanitJobs MCP route map",
      description: "Return the authenticated TanitJobs routes, apply flow and safety limits.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        routes: {
          search: PATHS.search,
          job: `${PATHS.job}/{id}/`,
          apply_form: `${PATHS.apply}?listing_id={id}&ajaxRelocate=1`,
          applications: PATHS.applications,
          saved_jobs: PATHS.savedJobs,
          profile: PATHS.profile,
          resume: PATHS.resume,
        },
        apply_flow: [
          "GET /job/{id}/ to verify not expired and not already applied.",
          "GET /apply-now/?listing_id={id}&ajaxRelocate=1 to read the prefilled form and CV options.",
          "POST /apply-now/ multipart/form-data with is_data_submitted=1, listing_id, id_resume, name, email, phone, comments.",
          "Optional file_tmp upload for a new CV.",
          "Success marker: Votre demande a été envoyée.",
        ],
        notes: [
          "Authentication uses PHPSESSID + session_key cookies from the cookie file.",
          "The MCP uses the profile email from the apply form by default to avoid typos.",
          "Applications are real and cannot be edited from the site.",
        ],
      })),
  );
}
