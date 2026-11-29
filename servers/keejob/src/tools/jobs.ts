import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import {
  applyJob,
  getJob,
  listFavorites,
  searchJobs,
  toggleFavorite,
} from "../client/keejob.js";
import { clampInt, runTool } from "./helpers.js";

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search Keejob jobs",
      description: "Search Keejob job offers by keyword and page.",
      inputSchema: {
        query: z.string().optional().describe("Keywords, e.g. développeur, React, Laravel."),
        page: z.number().int().min(1).max(LIMITS.maxPage).default(1),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs({
          query: args.query,
          page: args.page,
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
        });
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a Keejob job",
      description:
        "Fetch a Keejob job by ID or URL with structured JobPosting data, description, expiry, apply state and apply URL.",
      inputSchema: {
        id: z.number().int().positive().optional(),
        url: z.string().url().optional(),
        max_description_chars: z
          .number()
          .int()
          .min(500)
          .max(LIMITS.maxDescriptionChars)
          .default(15_000),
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
    "apply_job",
    {
      title: "Apply to a Keejob job",
      description:
        "Submit a real Keejob application with a saved/generated cover letter and existing CV documents. Irreversible. " +
        "If the job posts recruiter screening questions (screening_* fields), pass `answers`; an unanswered " +
        "mandatory question returns MISSING_ANSWERS with the question text and nothing is submitted.",
      inputSchema: {
        job_id: z.number().int().positive(),
        cover_letter_content: z.string().min(20).max(LIMITS.maxCoverLetterChars),
        cover_letter_id: z.number().int().positive().optional(),
        document_ids: z.array(z.number().int().positive()).optional(),
        main_cv_id: z.number().int().positive().optional(),
        country: z.string().default("788"),
        region: z.string().default("Sousse"),
        phone: z.string().default(process.env.KEEJOB_PHONE ?? ""),
        answers: z
          .record(z.string(), z.string())
          .optional()
          .describe('Recruiter screening answers keyed by field name, e.g. { "screening_54": "Oui" }.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await applyJob({
          jobId: args.job_id,
          coverLetterContent: args.cover_letter_content,
          coverLetterId: args.cover_letter_id,
          documentIds: args.document_ids,
          mainCvId: args.main_cv_id,
          country: args.country,
          region: args.region,
          phone: args.phone,
          answers: args.answers,
        });
        return {
          ok: true,
          message: result.message,
          job: { id: result.job.id, title: result.job.title, company: result.job.company, url: result.job.url },
          cover_letter: result.cover_letter,
          documents: result.documents,
          receipt: result.receipt,
        };
      }),
  );

  server.registerTool(
    "favorite_job",
    {
      title: "Favorite/unsave a Keejob job",
      description: "Add or remove a Keejob job from favorites.",
      inputSchema: {
        job_id: z.number().int().positive(),
        favorite: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await toggleFavorite(args.job_id, args.favorite);
        return { ok: result.ok, job_id: args.job_id, favorited: result.favorited };
      }),
  );

  server.registerTool(
    "list_favorites",
    {
      title: "List favorite Keejob jobs",
      description: "Return jobs saved in the Keejob favorites list.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const jobs = await listFavorites();
        return { ok: true, count: jobs.length, jobs };
      }),
  );
}
