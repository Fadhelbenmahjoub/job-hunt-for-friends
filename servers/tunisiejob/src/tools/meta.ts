import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APPLY_FIELDS, COOKIE_FILE, LIMITS, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import { getSiteInfo } from "../client/tunisiejob.js";
import { runTool } from "./helpers.js";

export function registerMetaTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get TunisieJob session and site info",
      description:
        "Return TunisieJob site metadata, open-offer count, internal vs aggregated split and authentication state.",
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
          tracker_file: TRACKER_FILE,
        };
      }),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get TunisieJob MCP route map",
      description: "Return the TunisieJob routes, internal/external split, apply flow and safety limits.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        routes: {
          search: PATHS.search,
          job_internal: "/jobs/{hex_id}/",
          job_external: "/jobs/external/{source}/{source_id}/{slug}/",
          apply_form: "/jobs/{hex_id}/apply/",
          applications: PATHS.applications,
          dashboard: PATHS.dashboard,
          profile: PATHS.profile,
          register: PATHS.register,
          login: PATHS.login,
          locations_api: PATHS.locationsApi,
          skills_api: PATHS.skillsApi,
          positions_api: PATHS.positionsApi,
        },
        offer_sources: {
          internal: "Offres hosted by TunisieJob's own RH platform: search card class tj-carte-interne, in-site apply form.",
          external:
            "Aggregated offers proxied from tanitjobs.com, keejob.com and others: the CTA leaves for the source site.",
        },
        apply_flow: [
          "GET /jobs/{id}/ verifies the offer is internal, open and not already applied.",
          "GET /jobs/{id}/apply/ returns the CSRF token and the applicant block (name, email, phone, experience).",
          `POST /jobs/{id}/apply/ form-encoded with csrfmiddlewaretoken + ${APPLY_FIELDS.coverLetter}.`,
          "The recruiter sees the profile-generated CV, so profile completeness matters for internal offers.",
          "External offers must be applied on their source portal (another MCP).",
        ],
        limits: {
          max_cover_letter_chars: LIMITS.maxCoverLetterChars,
          max_page_size: LIMITS.maxPageSize,
          max_skills: LIMITS.maxSkills,
        },
        notes: [
          "Session is a Django sessionid cookie stored in the cookie file; csrftoken is refreshed automatically.",
          "The site canonicalises to https://tunisiejob.tn (www redirects), so the MCP never uses www.",
          "Applications are real and cannot be edited afterwards.",
        ],
      })),
  );
}
