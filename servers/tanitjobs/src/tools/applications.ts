import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { applyJob, listSavedJobs, toggleSavedJob } from "../client/tanit.js";
import { runTool } from "./helpers.js";

export function registerApplicationTools(server: McpServer): void {
  server.registerTool(
    "apply_job",
    {
      title: "Apply to a TanitJobs job",
      description:
        "Submit a real TanitJobs application using the authenticated profile and an existing CV. " +
        "The profile email from the apply form is used by default. This is irreversible.",
      inputSchema: {
        job_id: z.number().int().positive(),
        comments: z
          .string()
          .min(20)
          .max(LIMITS.maxCommentsChars)
          .describe("Cover letter / message to the recruiter."),
        resume_id: z.number().int().positive().optional().describe("Existing TanitJobs CV ID."),
        cv_path: z
          .string()
          .optional()
          .describe("Optional local CV path to upload as a new file_tmp attachment."),
        answers: z
          .record(z.string(), z.string())
          .optional()
          .describe("Answers to employer screening questions, keyed by the answer[...] field name."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await applyJob({
          jobId: args.job_id,
          comments: args.comments,
          resumeId: args.resume_id,
          cvPath: args.cv_path,
          answers: args.answers,
        });
        return {
          ok: true,
          message: result.message,
          job: {
            id: result.job.id,
            title: result.job.title,
            company: result.job.company,
            url: result.job.url,
          },
          applicant: {
            name: result.form.name,
            email: result.form.email,
            phone: result.form.phone,
            resume_id: result.form.resumes.find((resume) => resume.selected)?.id ?? null,
          },
          receipt: result.receipt,
        };
      }),
  );

  server.registerTool(
    "save_job",
    {
      title: "Save or unsave a TanitJobs job",
      description: "Toggle a TanitJobs listing in the account's saved jobs.",
      inputSchema: {
        job_id: z.number().int().positive(),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await toggleSavedJob(args.job_id);
        return { ok: true, job_id: args.job_id, saved: result.saved };
      }),
  );

  server.registerTool(
    "list_saved_jobs",
    {
      title: "List saved TanitJobs jobs",
      description: "Return the jobs saved in the authenticated TanitJobs account.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const result = await listSavedJobs();
        return { ok: true, total: result.total, jobs: result.jobs };
      }),
  );
}
