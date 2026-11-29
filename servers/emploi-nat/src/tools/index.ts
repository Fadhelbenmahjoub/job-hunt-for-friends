import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { EDITABLE_FIELDS, FILES, LIMITS, PATHS, SITE } from "../config.js";
import { getDesiredJobs, getInfoPerso, getMenu, getPreview, getSoftSkills, getValidationStatus, updateProfile } from "../client/profil.js";
import { getQuestionnaireState } from "../client/questionnaire.js";
import { openPortal } from "../client/browser.js";
import { runTool } from "./helpers.js";

const READ = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Check the ANETI candidate session",
      description:
        "Report whether the controlled browser is signed in to the ANETI candidate space, the profile's validation state and the routes this server uses. Call it first: the account lives in the page's localStorage, not in a cookie file.",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => {
        const page = await openPortal(PATHS.profil, 3000);
        const info = await getInfoPerso();
        const validation = await getValidationStatus();
        return {
          ok: true,
          site: SITE.origin,
          public_site: SITE.publicOrigin,
          logged_in: true,
          page,
          profile: {
            name: null,
            email: info.email,
            phone: info.telephone,
            validated: info.isValid,
            address_present: Boolean(info.adresse),
            cin_file: info.cin_fichier,
            updated_at: info.updatedAt,
          },
          validation: validation.raw,
          cookie_file: FILES.cookies,
          notes: [
            "The session is the page's localStorage JWT; there is no cookie jar to export for the account.",
            "Writes are done through the site's own form because the save runs an invisible captcha.",
          ],
        };
      }),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Read the ANETI candidate profile",
      description:
        "Return the personal-information block (address, postcode, locality, email, phone, CIN file), the section list with what each one holds, and the preview summary. Use it before any update.",
      inputSchema: {
        include_preview: z
          .boolean()
          .optional()
          .describe("Also return the profile preview payload (default false; it is large)."),
      },
      annotations: READ,
    },
    async ({ include_preview }) =>
      runTool(async () => {
        await openPortal(PATHS.profil, 2500);
        const info = await getInfoPerso();
        const menu = await getMenu();
        const desiredJobs = await getDesiredJobs();
        const softSkills = await getSoftSkills();
        const validation = await getValidationStatus();
        const preview = include_preview ? await getPreview() : null;
        return {
          ok: true,
          personal: info,
          sections: menu.sections,
          complete: menu.complete,
          desired_jobs: desiredJobs,
          soft_skills: softSkills,
          validation: validation.raw,
          editable_fields: EDITABLE_FIELDS,
          preview,
        };
      }),
  );

  server.registerTool(
    "get_accompaniment_status",
    {
      title: "Check the ANETI positioning questionnaire",
      description:
        "Open the Service Accompagnement questionnaire (diagnostic.emploi.nat.tn/en/ce), answer the experience question with Oui in the page, press its add-experience button and report whether the form renders. Nothing is submitted and no answer is saved; use it to find out whether the questionnaire can be filled yet.",
      inputSchema: {},
      annotations: READ,
    },
    async () => runTool(async () => ({ ok: true, ...(await getQuestionnaireState()) })),
  );

  server.registerTool(
    "update_profile",
    {
      title: "Update the ANETI address block",
      description:
        "Change address, postcode, locality or observations in the personal-information section. Dry run by default: it shows the before/after it would save. Only dry_run: false presses the site's Continuer button, which saves the step; the server then reads the API back and reports what really changed. Text comes from the hub profile, never invented.",
      inputSchema: {
        fields: z
          .object({
            adresse: z.string().min(3).max(LIMITS.maxAddressChars).optional().describe("Street address, e.g. 'Avenue Habib Bourguiba, Tunis'."),
            code_postal: z.string().regex(/^\d{4}$/).optional().describe("Four-digit Tunisian postcode, e.g. '4051'."),
            localite: z.string().min(2).max(80).optional().describe("Locality, e.g. 'Tunis'."),
            observation: z.string().max(500).optional().describe("Free-text observations; an empty string clears it."),
          })
          .describe("Only the fields to change."),
        dry_run: z.boolean().optional().describe("Default true. false saves through the site's own form."),
      },
      annotations: WRITE,
    },
    async ({ fields, dry_run }) => runTool(async () => updateProfile({ fields, dry_run })),
  );
}
