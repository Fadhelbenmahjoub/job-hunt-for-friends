import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BROWSER, COOKIE_FILE, PATHS, RECEIPT_DIR, SITE } from "../config.js";
import { getSessionInfo } from "../client/emploitunisie.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Emploi Tunisie site info",
      description: "Return the site, login state and local paths used by this MCP.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const session = await getSessionInfo();
        return {
          ok: true,
          site: SITE.origin,
          logged_in: session.logged_in,
          browser: BROWSER.url,
          cookie_file: COOKIE_FILE,
          receipt_dir: RECEIPT_DIR,
        };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get Emploi Tunisie route map",
      description: "Return the routes and flows this MCP drives on emploitunisie.com (static, no network).",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        browser: BROWSER.url,
        cookie_file: COOKIE_FILE,
        receipt_dir: RECEIPT_DIR,
        routes: {
          search: `${PATHS.search}?keys={query}&page={n}`,
          job: `${PATHS.job}/{slug}-{id}`,
          company: `${PATHS.company}/{recruiter_id}`,
          apply: `${PATHS.job}/{slug}-{id}#form-express-application`,
          profile: PATHS.profile,
          login: PATHS.login,
        },
        flows: [
          "Search and job pages are read from the controlled browser because the site is behind Cloudflare.",
          "Job details prefer the schema.org JobPosting block, then fall back to the DOM.",
          "Applications use the express form; the CV is uploaded through the Drupal file field, then fields are filled and submitted.",
          "Every submission writes a JSON + TXT receipt and appends one tracker row.",
        ],
        notes: [
          "The MCP never stores passwords; the browser session (or the exported cookie jar) owns authentication.",
          "Required questions without an answer abort with MISSING_ANSWERS instead of being guessed.",
        ],
      })),
  );
}
