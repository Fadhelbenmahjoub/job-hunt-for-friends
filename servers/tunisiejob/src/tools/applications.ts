import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { applyJob } from "../client/tunisiejob.js";
import { runTool } from "./helpers.js";

export function registerApplicationTools(server: McpServer): void {
  server.registerTool(
    "apply_job",
    {
      title: "Apply to a TunisieJob offer",
      description:
        "Submit a real in-site TunisieJob application with a cover letter. Use `url` for aggregated " +
        "/jobs/external/... offers; those return EXTERNAL_APPLICATION with the source URL (no submission). " +
        "Checks expiry, the site's applied flag and existing receipts first. Irreversible.",
      inputSchema: {
        job_id: z.string().min(3).optional().describe("Internal TunisieJob offer id. Use `url` for aggregated offers."),
        url: z
          .string()
          .url()
          .optional()
          .describe("Full TunisieJob URL. Required for aggregated /jobs/external/... offers."),
        cover_letter: z
          .string()
          .min(LIMITS.minCoverLetterChars)
          .max(LIMITS.maxCoverLetterChars)
          .describe("Cover letter sent to the recruiter (French, tailored to the offer)."),
        dry_run: z
          .boolean()
          .default(false)
          .describe("Validate the offer and form without posting; nothing is submitted."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.job_id && !args.url) {
          throw new Error("Provide `job_id` (internal offer) or `url` (aggregated offer).");
        }
        const result = await applyJob({
          jobId: args.url ?? args.job_id!,
          coverLetter: args.cover_letter,
          dryRun: args.dry_run,
        });
        return {
          ok: true,
          dry_run: result.dry_run,
          message: result.message,
          job: {
            id: result.job.id,
            title: result.job.title,
            company: result.job.company,
            location: result.job.location,
            url: result.job.url,
          },
          applicant: result.form.applicant,
          receipt: result.receipt ?? null,
          tracker: result.tracker ?? null,
        };
      }),
  );
}
