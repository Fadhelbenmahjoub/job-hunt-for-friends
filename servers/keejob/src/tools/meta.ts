import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { COOKIE_FILE, PATHS, RECEIPT_DIR, SITE } from "../config.js";
import { getSiteInfo } from "../client/keejob.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Keejob session info",
      description: "Return Keejob total jobs and authentication state.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const info = await getSiteInfo();
        return { ok: true, ...info, cookie_file: COOKIE_FILE, receipt_dir: RECEIPT_DIR };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get Keejob MCP route map",
      description: "Return the Keejob routes used for profile, documents, jobs and applications.",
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
          apply: `${PATHS.apply}/{id}/postuler/`,
          profile: PATHS.profileView,
          personal: PATHS.personal,
          professional: PATHS.professional,
          degrees: PATHS.degree,
          experiences: PATHS.experience,
          languages: PATHS.language,
          skills: PATHS.skill,
          further: PATHS.further,
          documents: PATHS.documents,
          coverLetters: PATHS.coverLetters,
          applications: PATHS.applications,
          favorites: PATHS.favorites,
          savedSearches: PATHS.savedSearches,
        },
        notes: [
          "All profile and CV forms are submitted with the session cookies and Django CSRF token.",
          "The apply flow creates or reuses a saved cover letter, attaches existing documents, and selects the main CV.",
          "Application receipts are written to the configured receipt directory.",
        ],
      })),
  );
}
