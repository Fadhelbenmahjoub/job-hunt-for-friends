import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import { getApplyForm, getJob, searchJobs } from "../client/tanit.js";
import { clampInt, runTool } from "./helpers.js";

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search TanitJobs",
      description:
        "Search authenticated TanitJobs listings by keyword and location. Returns job cards with company, location, contract and URL.",
      inputSchema: {
        query: z.string().min(1).describe("Keywords, e.g. développeur, React, Laravel, data."),
        location: z.string().optional().describe("City or address, e.g. Tunis, Sousse."),
        radius: z.number().int().min(1).max(200).default(50),
        listing_type: z.string().default("Job").describe("Job, Internship or Training."),
        page: z.number().int().min(1).max(LIMITS.maxPage).default(1),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(LIMITS.defaultPageSize),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs({
          query: args.query,
          location: args.location,
          radius: args.radius,
          listingType: args.listing_type,
          page: args.page,
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
        });
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "latest_jobs",
    {
      title: "Latest TanitJobs listings",
      description: "Return the latest TanitJobs listings, optionally filtered by keyword and location.",
      inputSchema: {
        query: z.string().optional(),
        location: z.string().optional(),
        limit: z.number().int().min(1).max(LIMITS.maxPageSize).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchJobs({
          query: args.query,
          location: args.location,
          page: 1,
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
        });
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a TanitJobs listing",
      description:
        "Fetch a TanitJobs job by ID or URL. Returns structured JobPosting data, description, expiry, applied state and apply URL.",
      inputSchema: {
        id: z.number().int().positive().optional(),
        url: z.string().url().optional(),
        max_description_chars: z
          .number()
          .int()
          .min(500)
          .max(LIMITS.maxDescriptionChars)
          .default(15_000),
        include_html: z.boolean().default(false),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        if (!args.id && !args.url) throw new Error("Provide `id` or `url`.");
        const job = await getJob(args.id ?? args.url!);
        const description = job.description_text.slice(0, args.max_description_chars);
        const result: Record<string, unknown> = {
          ...job,
          description_text: description,
          description_truncated: job.description_text.length > args.max_description_chars,
        };
        if (!args.include_html) delete result.description_html;
        return { ok: true, job: result };
      }),
  );

  server.registerTool(
    "get_apply_form",
    {
      title: "Inspect a TanitJobs application form",
      description:
        "Read the prefilled application form for a job: profile name/email/phone, available CVs and cover-letter field. Does not submit.",
      inputSchema: {
        job_id: z.number().int().positive(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const form = await getApplyForm(args.job_id);
        return {
          ok: true,
          form: {
            listing_id: form.listing_id,
            action: form.action,
            name: form.name,
            email: form.email,
            phone: form.phone,
            resumes: form.resumes,
            questions: form.questions,
            file_field: form.file_field,
            has_form_token: Boolean(form.form_token),
            error: form.error,
          },
        };
      }),
  );
}
