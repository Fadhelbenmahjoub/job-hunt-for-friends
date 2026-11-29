import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { addCvSkills, deleteCvItem, getCvForm, listCvSkills, updateCv } from "../client/bayt.js";
import { runTool } from "./helpers.js";

const fields = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
);

export function registerCvTools(server: McpServer): void {
  server.registerTool(
    "get_cv_form",
    {
      title: "Inspect a Bayt CV form",
      description:
        "Return the fields and options for a Bayt CV section. Common names: targetJob, personalInformation, experience, education, skills, languagesProfile, certification, hobbies, socialProfiles, contact, experienceSalary.",
      inputSchema: {
        form_name: z.string().min(1),
        item_id: z.number().int().positive().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const form = await getCvForm(args.form_name, args.item_id);
        return { ok: true, form };
      }),
  );

  server.registerTool(
    "update_cv",
    {
      title: "Update a Bayt CV section",
      description:
        "Submit a Bayt CV section form. Use get_cv_form first to inspect field names, current values and options.",
      inputSchema: {
        form_name: z.string().min(1),
        item_id: z.number().int().positive().optional(),
        fields,
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await updateCv(args.form_name, args.fields, args.item_id);
        return result;
      }),
  );

  server.registerTool(
    "list_cv_skills",
    {
      title: "List the skills on the Bayt CV",
      description:
        "Return the skills shown on the Bayt CV with their ids. Use an id with delete_cv_item (form_name 'skills') to remove one.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, skills: await listCvSkills() })),
  );

  server.registerTool(
    "add_cv_skills",
    {
      title: "Add skills to the Bayt CV",
      description:
        "Add several skills in one request (the site accepts any typed text). Skills already covered by an existing tag are skipped. " +
        "Dry run unless confirm=true; on confirm it re-reads the skill tags and reports which are really on the CV.",
      inputSchema: {
        skills: z.array(z.string().min(2).max(60)).min(1).max(30).describe("e.g. ['PostgreSQL', 'Docker', 'Next.js']."),
        confirm: z.boolean().default(false).describe("false = dry run (default). true = save."),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) => runTool(() => addCvSkills(args.skills, args.confirm)),
  );

  server.registerTool(
    "delete_cv_item",
    {
      title: "Delete one Bayt CV entry",
      description:
        "Delete one entry (education, experience, ...) from the Bayt CV by its item id (see get_cv_form / the CV page). " +
        "Dry run unless confirm=true: it shows the entry text first. Irreversible; any attachment on the entry goes with it.",
      inputSchema: {
        form_name: z.string().min(1).describe("e.g. education, experience"),
        item_id: z.number().int().positive(),
        confirm: z.boolean().default(false),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) => runTool(() => deleteCvItem(args.form_name, args.item_id, args.confirm)),
  );
}
