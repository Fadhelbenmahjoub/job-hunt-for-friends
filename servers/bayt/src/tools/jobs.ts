import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { applyJob, getApplyForm, getJob, searchJobs } from "../client/bayt.js";
import { applyManual, assertConfirmed, previewManual } from "../client/manual.js";
import { AppError } from "job-application-core";
import { runTool } from "./helpers.js";

const answerSchema = z.object({
  question_contains: z
    .string()
    .min(3)
    .describe("Case-insensitive fragment of the form question, e.g. 'years of experience'."),
  answer: z.string().min(1).describe("Exact answer to type or to match an option label."),
});

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search Bayt jobs",
      description:
        "Search Bayt jobs by keyword and optional country. The keyword is applied through Bayt's " +
        "slug route (/en/<country>/jobs/<keyword>-jobs/), which is the only form that filters.",
      inputSchema: {
        query: z.string().min(1),
        country: z.string().optional().describe("Country slug, e.g. tunisia, uae, qatar."),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(20),
        page: z.number().int().min(1).max(50).default(1),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs(args.query, args.country, args.limit, args.page);
        return { ok: true, page: args.page, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a Bayt job",
      description: "Fetch a Bayt job by ID or URL, including description, location, expiry and Easy Apply URL.",
      inputSchema: {
        id: z.number().int().positive().optional(),
        url: z.string().url().optional(),
        max_description_chars: z.number().int().min(500).max(LIMITS.maxDescriptionChars).default(15_000),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.id && !args.url) throw new Error("Provide `id` or `url`.");
        const job = await getJob(args.id ?? args.url!);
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
    "get_apply_form",
    {
      title: "Inspect a Bayt Easy Apply form",
      description: "Return the prefilled Bayt apply form: email, phone, CV choices, follow/alerts options.",
      inputSchema: {
        job_id: z.number().int().positive(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const form = await getApplyForm(args.job_id);
        return { ok: true, form };
      }),
  );

  server.registerTool(
    "apply_job",
    {
      title: "Apply to a Bayt job",
      description: "Submit a real Bayt Easy Apply application using the authenticated profile and selected CV. Irreversible.",
      inputSchema: {
        job_id: z.number().int().positive(),
        cv_id: z.string().optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        phone_area: z.string().default("216"),
        answers: z
          .array(answerSchema)
          .default([])
          .describe("Answers for Bayt's optional Job Questionnaire, matched by a fragment of the question text."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await applyJob({
          jobId: args.job_id,
          cvId: args.cv_id,
          email: args.email,
          phone: args.phone,
          phoneArea: args.phone_area,
          answers: args.answers,
        });
        return result;
      }),
  );

  const manualShape = {
    job_id: z.number().int().positive().optional().describe("Bayt job id used for the receipt and duplicate check."),
    url: z.string().url().optional().describe("Bayt job URL, when the id is unknown."),
    apply_url: z
      .string()
      .url()
      .optional()
      .describe("Form URL to drive. Defaults to the Bayt job page, which follows the portal's Apply button."),
    answers: z.array(answerSchema).default([]),
    resume_path: z.string().optional().describe("CV PDF to attach when the form has a file input."),
    max_steps: z.number().int().min(1).max(20).default(12),
  };

  server.registerTool(
    "resolve_apply_targets",
    {
      title: "Classify how a set of Bayt jobs is applied to",
      description:
        "Prefer search_jobs: each card has easy_apply true/false and costs nothing. This tool opens each job's apply URL, and for an employer hand-off Bayt answers by redirecting to the employer AND recording a click-through in the account's applications list (seen 2026-11-20 on Michael Page and Example Group; the employer receives nothing). So it is not read-only: use it only on jobs you are prepared to see listed as applied. It does not follow the hand-off further; employer_url is only set when Bayt itself redirects there. One navigation per job (max 8).",
      inputSchema: {
        job_ids: z.array(z.number().int().positive()).min(1).max(8).describe("Bayt job ids from search_jobs."),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ job_ids }) =>
      runTool(async () => {
        const results: Array<Record<string, unknown>> = [];
        for (const jobId of job_ids) {
          try {
            const form = await getApplyForm(jobId, { resolveEmployer: false });
            results.push({ job_id: jobId, kind: "easy_apply", cv_id: form.cv_id, email: form.email });
          } catch (error) {
            if (error instanceof AppError && error.code === "EXTERNAL_APPLICATION") {
              const details = (error.details ?? {}) as { employer_url?: string | null };
              results.push({
                job_id: jobId,
                kind: "external",
                employer_url: details.employer_url ?? null,
              });
            } else {
              results.push({
                job_id: jobId,
                kind: "unknown",
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
        }
        return { ok: true, results };
      }),
  );

  server.registerTool(
    "preview_manual_application",
    {
      title: "Preview a Bayt manual application",
      description:
        "Drive the real application form (including employer sites reached from Bayt) without submitting, and report required questions that still need answers. Starts a real session; never submits.",
      inputSchema: manualShape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.job_id && !args.url) throw new Error("Provide `job_id` or `url`.");
        const job = await getJob(args.job_id ?? args.url!);
        return previewManual({
          job: {
            id: job.id,
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
          },
          applyUrl: args.apply_url,
          answers: args.answers,
          resumePath: args.resume_path,
          maxSteps: args.max_steps,
        });
      }),
  );

  server.registerTool(
    "apply_manual",
    {
      title: "Apply through a Bayt manual/external form",
      description:
        "Fill and submit a multi-step application form that Bayt does not expose as Easy Apply (portal hand-off or external employer site). Irreversible. Requires confirm=true after a successful preview.",
      inputSchema: {
        ...manualShape,
        confirm: z
          .boolean()
          .default(false)
          .describe("Must be true to submit. Preview first with preview_manual_application."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.job_id && !args.url) throw new Error("Provide `job_id` or `url`.");
        assertConfirmed(false, args.confirm);
        const job = await getJob(args.job_id ?? args.url!);
        return applyManual({
          job: {
            id: job.id,
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
          },
          applyUrl: args.apply_url,
          answers: args.answers,
          resumePath: args.resume_path,
          maxSteps: args.max_steps,
        });
      }),
  );
}
