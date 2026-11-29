import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getPage } from "../client/http.js";
import { PATHS, SERVER, SITE } from "../config.js";
import { isLoggedIn, parseCandidate, toProfile } from "../domain/parse.js";
import { AppError } from "../util/errors.js";

async function loadProfile() {
  const res = await getPage(PATHS.profile);
  if (res.status !== 200 || !isLoggedIn(res.body)) {
    throw new AppError(
      "SESSION_EXPIRED",
      "Talents2Germany session is not authenticated. Update talents2germany-cookies.json with a fresh token cookie.",
    );
  }
  return parseCandidate(res.body)!;
}

export function registerProfileTools(server: McpServer): void {
  server.tool(
    "get_site_info",
    "Check the Talents2Germany session and return the signed-in account id and site metadata.",
    {},
    async () => {
      const candidate = await loadProfile();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                ok: true,
                site: SITE.origin,
                name: SITE.name,
                logged_in: true,
                account_id: candidate.candidate_id ?? null,
                job_title: candidate.job_title ?? null,
                server: SERVER.name,
                version: SERVER.version,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "get_profile",
    "Return the signed-in candidate profile from Talents2Germany: identity, education, experiences, certificates, achievements, projects and files.",
    {},
    async () => {
      const candidate = await loadProfile();
      return {
        content: [{ type: "text", text: JSON.stringify(toProfile(candidate), null, 2) }],
      };
    },
  );
}
