import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PROFILE_FIELDS } from "../config.js";
import { getProfile, listApplications, updateProfile } from "../client/tunisiejob.js";
import { runTool } from "./helpers.js";

export function registerAccountTools(server: McpServer): void {
  server.registerTool(
    "get_profile",
    {
      title: "Get the TunisieJob candidate profile",
      description:
        "Return the authenticated candidate profile: completion score, personal fields, skills, experiences, " +
        "education and certificates. The site generates the CV sent with applications from this data.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const profile = await getProfile();
        return { ok: true, profile };
      }),
  );

  server.registerTool(
    "update_profile",
    {
      title: "Update the TunisieJob candidate profile",
      description:
        "Save profile fields, skills, experiences, education or certificates. The form posts the whole profile, " +
        "so untouched sections are re-sent from the current page. Returns a before/after comparison.",
      inputSchema: {
        fields: z
          .object({
            first_name: z.string().min(1).optional(),
            last_name: z.string().min(1).optional(),
            phone_country_code: z.string().optional(),
            phone: z.string().regex(/^\d{8}$/).optional(),
            governorate: z.string().optional(),
            location: z.string().optional(),
            experience_years: z.number().int().min(0).max(60).optional(),
            desired_position: z.string().optional(),
            desired_salary: z.number().int().min(0).max(100_000).optional(),
            availability: z.enum(["immediate", "2_weeks", "1_month", "negotiable"]).optional(),
          })
          .optional(),
        skills: z.array(z.string().min(1)).max(60).optional(),
        experiences: z
          .array(
            z.object({
              title: z.string().min(1),
              company: z.string().min(1),
              start: z
                .string()
                .regex(/^(\d{4}-\d{2})?$/)
                .optional()
                .describe("YYYY-MM, empty when unknown."),
              end: z
                .string()
                .regex(/^(\d{4}-\d{2})?$/)
                .optional()
                .describe("YYYY-MM, empty for a current role."),
              description: z.string().optional(),
            }),
          )
          .max(10)
          .optional(),
        education: z
          .array(
            z.object({
              degree: z.string().min(1),
              school: z.string().min(1),
              year: z.string().regex(/^\d{4}$/).optional(),
              field: z.string().optional(),
            }),
          )
          .max(10)
          .optional(),
        certificates: z.array(z.string().min(1)).max(20).optional(),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const known = new Set<string>(PROFILE_FIELDS);
        for (const key of Object.keys(args.fields ?? {})) {
          if (!known.has(key)) throw new Error(`Unknown profile field: ${key}`);
        }
        const result = await updateProfile({
          fields: args.fields,
          skills: args.skills,
          experiences: args.experiences,
          education: args.education,
          certificates: args.certificates,
        });
        return {
          ok: true,
          changed: result.changed,
          before_completion: result.before.completion,
          after_completion: result.after.completion,
          profile: result.after,
        };
      }),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List TunisieJob applications",
      description: "Return the applications sent from this TunisieJob account with status and dates.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const result = await listApplications();
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_account",
    {
      title: "Get the TunisieJob account overview",
      description:
        "Combine the candidate profile, applications and session state so one call proves the account is usable.",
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
          recent_applications: applications.rows.slice(0, 10),
        };
      }),
  );
}
