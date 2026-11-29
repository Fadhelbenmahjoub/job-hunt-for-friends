import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS, RECEIPT_DIR, TRACKER_FILE } from "../config.js";
import {
  getApiInfo,
  getApplicationStatus,
  getApplyInfo,
  getJob,
  getPayPreference,
  getProfile,
  getSiteInfo,
  listApplications,
  listSavedJobs,
  saveJob,
  searchJobs,
  setPayPreference,
} from "../client/indeed.js";
import { applyToJob, previewApplication } from "../client/apply.js";
import { runTool } from "./helpers.js";

const answerSchema = z.object({
  question_contains: z
    .string()
    .min(2)
    .describe("Substring of the employer question, matched accent/case-insensitively."),
  answer: z.string().min(1).describe("Answer text, or the option label for radios/selects."),
});

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Indeed session info",
      description: "Return Indeed login/onboarding state from the controlled browser.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, ...(await getSiteInfo()) })),
  );

  server.registerTool(
    "get_api_info",
    {
      title: "Get Indeed MCP route map",
      description: "Return the Indeed routes, receipts folder and current automation limits.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(getApiInfo),
  );

  server.registerTool(
    "get_pay_preference",
    {
      title: "Get Indeed minimum pay preference",
      description: "Read the current onboarding pay preference.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, ...(await getPayPreference()) })),
  );

  server.registerTool(
    "set_pay_preference",
    {
      title: "Set Indeed minimum pay preference",
      description:
        "Set the minimum base pay on Indeed's onboarding step and continue. Only useful while onboarding is unfinished: afterwards /onboarding/pay reopens the wizard, and the saved pay lives in the profile's Preferences tab (read it with get_pay_preference).",
      inputSchema: {
        minimum_pay: z.string().min(1).describe("Numeric amount, e.g. 2500."),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) => runTool(async () => await setPayPreference(args.minimum_pay)),
  );

  server.registerTool(
    "search_jobs",
    {
      title: "Search Indeed jobs",
      description:
        "Search Indeed jobs by keyword. Indeed has no Tunisia site: any other location returns US inventory (verified 2026-11-19), so pass location 'remote' for roles he can take from Tunisia (remote filter applied).",
      inputSchema: {
        query: z.string().min(1),
        location: z.string().optional().describe("City, or 'remote' for the remote filter (the only useful value from Tunisia)."),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs(args.query, args.location, args.limit);
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get an Indeed job",
      description: "Fetch an Indeed job by key or URL.",
      inputSchema: {
        key: z.string().min(1).optional(),
        url: z.string().url().optional(),
        max_description_chars: z.number().int().min(500).max(LIMITS.maxDescriptionChars).default(15_000),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.key && !args.url) throw new Error("Provide `key` or `url`.");
        const job = await getJob(args.key ?? args.url!);
        return {
          ok: true,
          job: {
            ...job,
            description_text: job.description_text.slice(0, args.max_description_chars),
            description_truncated: job.description_text.length > args.max_description_chars,
          },
        };
      }),
  );

  server.registerTool(
    "get_apply_info",
    {
      title: "Inspect an Indeed apply target",
      description:
        "Report whether a job uses Indeed smart apply or an employer site, whether it was already applied to, and the resume that would be uploaded. Read-only.",
      inputSchema: {
        key: z.string().min(1).describe("Indeed job key (`jk`)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, ...(await getApplyInfo(args.key)) })),
  );

  server.registerTool(
    "preview_application",
    {
      title: "Preview an Indeed application",
      description:
        "Walk the Indeed smart-apply funnel, fill every answer it can, and stop at the review page without submitting. Returns missing required questions.",
      inputSchema: {
        key: z.string().min(1),
        answers: z.array(answerSchema).default([]),
        resume_path: z.string().optional(),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await previewApplication({
          key: args.key,
          answers: args.answers,
          resume_path: args.resume_path,
        });
        return result;
      }),
  );

  server.registerTool(
    "apply_job",
    {
      title: "Apply to an Indeed job",
      description:
        "Submit a real Indeed smart-apply application. Refuses duplicate applications, stops on unanswered required questions, writes a JSON+TXT receipt and appends a tracker row. Employer-site jobs are reported as external and never automated.",
      inputSchema: {
        key: z.string().min(1).describe("Indeed job key (`jk`)."),
        answers: z
          .array(answerSchema)
          .default([])
          .describe("Answers for employer screening questions, matched by question substring."),
        resume_path: z.string().optional().describe("Resume PDF to upload when the form asks for one."),
        dry_run: z
          .boolean()
          .default(false)
          .describe("When true, stop at the review page and never click Submit."),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () =>
        applyToJob({
          key: args.key,
          answers: args.answers,
          resume_path: args.resume_path,
          dry_run: args.dry_run,
        }),
      ),
  );

  server.registerTool(
    "save_job",
    {
      title: "Save an Indeed job",
      description: "Click Save on an Indeed job so it appears in My Jobs → Saved.",
      inputSchema: {
        key: z.string().min(1),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) => runTool(async () => await saveJob(args.key)),
  );

  server.registerTool(
    "list_saved_jobs",
    {
      title: "List saved Indeed jobs",
      description: "Return the jobs saved in My Jobs → Saved.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const jobs = await listSavedJobs();
        return { ok: true, total: jobs.length, jobs };
      }),
  );

  server.registerTool(
    "get_application_status",
    {
      title: "Get Indeed application status",
      description:
        "Combine the live job page, Indeed's applied state and any local receipts for one job key.",
      inputSchema: {
        key: z.string().min(1),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, ...(await getApplicationStatus(args.key)) })),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List Indeed applications",
      description: "Return Indeed applications visible in My Jobs.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const applications = await listApplications();
        return { ok: true, total: applications.length, applications };
      }),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get Indeed profile/settings page",
      description: "Return the current Indeed profile/settings page text.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => runTool(async () => ({ ok: true, ...(await getProfile()) })),
  );

  server.registerTool(
    "get_apply_paths",
    {
      title: "Get Indeed receipt and tracker paths",
      description: "Return where Indeed receipts and tracker rows are written.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      runTool(async () => ({
        ok: true,
        receipts: RECEIPT_DIR,
        tracker: TRACKER_FILE,
      })),
  );
}
