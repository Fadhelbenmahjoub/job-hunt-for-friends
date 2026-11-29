import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { applyJob, findJobsToApply, getApplyForm, getCompany, getJob, searchJobs } from "../client/emploitunisie.js";
import { runTool } from "./helpers.js";

const jobRef = {
  id: z
    .string()
    .min(1)
    .describe("Job URL, slug-id (e.g. developpeur-full-stack-508657) or numeric node id."),
};

const answerSchema = z.object({
  question_contains: z
    .string()
    .min(3)
    .describe("Case-insensitive fragment of the form label, e.g. 'prénom' or 'années d'expérience'."),
  answer: z.string().min(1).describe("Exact answer, or the option label for a select/radio question."),
});

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search Emploi Tunisie jobs",
      description:
        "Search emploitunisie.com offers by keyword. Returns normalized cards with company, region, contract, experience, education, skills and date.",
      inputSchema: {
        query: z.string().min(1).optional().describe("Keyword, e.g. 'développeur full stack'."),
        page: z.number().int().min(0).max(200).default(0).describe("Zero-based results page."),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs(args.query, args.page, args.limit);
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get an Emploi Tunisie job",
      description:
        "Fetch one offer: full description, company, region, contract, experience, education, skills, publication date, expiry and apply URL.",
      inputSchema: {
        ...jobRef,
        max_description_chars: z.number().int().min(500).max(LIMITS.maxDescriptionChars).default(15_000),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const job = await getJob(args.id);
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
    "get_company",
    {
      title: "Get an Emploi Tunisie recruiter",
      description: "Fetch a recruiter profile (sector, website, description) and its open offers.",
      inputSchema: {
        id: z.string().min(1).describe("Recruiter URL or numeric id, e.g. 396335."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, company: await getCompany(args.id) })),
  );

  server.registerTool(
    "find_jobs_to_apply",
    {
      title: "Find Emploi Tunisie jobs not yet applied to",
      description:
        "Search offers and use the site's own endpoint to drop every job this candidate already applied to. Returns ready-to-apply cards plus the skipped ones.",
      inputSchema: {
        query: z.string().min(1).optional(),
        page: z.number().int().min(0).max(200).default(0),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await findJobsToApply(args.query, args.page, args.limit);
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_apply_form",
    {
      title: "Inspect the express application form",
      description:
        "Return the real application form fields for a job: labels, required flags, select options, login requirement and closed/already-applied state.",
      inputSchema: jobRef,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, form: await getApplyForm(args.id) })),
  );

  server.registerTool(
    "preview_application",
    {
      title: "Preview an Emploi Tunisie application",
      description:
        "Fill the real express form (profile data, CV upload, cover letter) and stop before submitting. Reports any required question that still needs an answer.",
      inputSchema: {
        ...jobRef,
        answers: z.array(answerSchema).default([]),
        resume_path: z.string().optional().describe("CV PDF to upload. Defaults to the configured CV."),
        max_steps: z.number().int().min(1).max(20).default(10),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        return applyJob({
          job: args.id,
          answers: args.answers,
          resumePath: args.resume_path,
          dryRun: true,
          maxSteps: args.max_steps,
        });
      }),
  );

  server.registerTool(
    "apply_job",
    {
      title: "Apply to an Emploi Tunisie job",
      description:
        "Submit the express application form with the candidate profile, configured CV and a tailored cover letter. Irreversible: run preview_application first.",
      inputSchema: {
        ...jobRef,
        answers: z.array(answerSchema).default([]),
        resume_path: z.string().optional(),
        confirm: z.boolean().default(false).describe("Must be true to submit."),
        max_steps: z.number().int().min(1).max(20).default(10),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.confirm) {
          return {
            ok: false,
            status: "confirmation_required",
            message: "Set confirm=true to submit, or call preview_application to inspect the form first.",
          };
        }
        return applyJob({
          job: args.id,
          answers: args.answers,
          resumePath: args.resume_path,
          dryRun: false,
          maxSteps: args.max_steps,
        });
      }),
  );
}
