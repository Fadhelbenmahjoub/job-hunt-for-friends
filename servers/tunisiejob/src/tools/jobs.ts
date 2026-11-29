import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import {
  getApplyForm,
  getJob,
  getProfileOptions,
  searchJobs,
  searchSkills,
} from "../client/tunisiejob.js";
import { clampInt, runTool } from "./helpers.js";

export function registerJobTools(server: McpServer): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search TunisieJob",
      description:
        "Search TunisieJob's feed (its own offers plus offers aggregated from tanitjobs.com/keejob.com). " +
        "Returns cards with source, internal flag, company, location, contract, date and salary.",
      inputSchema: {
        query: z.string().optional().describe("Keywords, e.g. react, développeur, full stack, data."),
        location: z.string().optional().describe("City or governorate, e.g. Tunis, Sousse."),
        contract: z.string().optional().describe("Contract filter, e.g. CDI, CDD, Stage, SIVP."),
        industry: z.string().optional().describe("Sector filter, e.g. informatique."),
        sort: z.enum(["recent", "company", "salary"]).optional(),
        internal_only: z
          .boolean()
          .default(false)
          .describe("Keep only offers hosted on TunisieJob itself (the ones this MCP can apply to)."),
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
          contract: args.contract,
          industry: args.industry,
          sort: args.sort,
          internalOnly: args.internal_only,
          page: args.page,
          limit: clampInt(args.limit, 1, LIMITS.maxPageSize),
        });
        return { ok: true, ...result };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a TunisieJob offer",
      description:
        "Fetch an offer by URL (internal /jobs/<hex>/ or aggregated /jobs/external/<source>/<id>/<slug>/) " +
        "or by internal hex id. Returns JobPosting data, facts, expiry, applied state and the apply URL.",
      inputSchema: {
        id: z.string().min(3).optional().describe("Internal TunisieJob hex id."),
        url: z.string().url().optional().describe("Full TunisieJob URL, required for aggregated offers."),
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
        const result: Record<string, unknown> = {
          ...job,
          description_text: job.description_text.slice(0, args.max_description_chars),
          description_truncated: job.description_text.length > args.max_description_chars,
        };
        if (!args.include_html) delete result.description;
        return { ok: true, job: result };
      }),
  );

  server.registerTool(
    "get_apply_form",
    {
      title: "Inspect a TunisieJob application form",
      description:
        "Read the in-site application form for an internal offer: applicant identity from the profile, " +
        "CSRF presence and cover-letter field. Never submits.",
      inputSchema: {
        job_id: z.string().min(3).describe("Internal TunisieJob offer id."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const form = await getApplyForm(args.job_id);
        return {
          ok: true,
          form: {
            job_id: form.job_id,
            title: form.title,
            company: form.company,
            action: form.action,
            applicant: form.applicant,
            cover_letter_prefilled: form.cover_letter.length > 0,
            has_csrf: Boolean(form.token),
          },
        };
      }),
  );

  server.registerTool(
    "get_profile_options",
    {
      title: "Get TunisieJob profile reference data",
      description:
        "Return the governorates and localities accepted by the candidate profile, plus availability values and degrees. " +
        "Pass `governorate` to keep the locality payload small.",
      inputSchema: {
        governorate: z.string().optional().describe("Governorate name, e.g. Sousse."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const options = await getProfileOptions(args.governorate);
        return { ok: true, ...options };
      }),
  );

  server.registerTool(
    "search_skills",
    {
      title: "Search TunisieJob skill vocabulary",
      description:
        "Search the 17k-entry skill vocabulary used by the TunisieJob profile so `update_profile` saves recognised labels.",
      inputSchema: {
        query: z.string().min(2),
        limit: z.number().int().min(1).max(60).default(20),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchSkills(args.query, args.limit);
        return { ok: true, query: args.query, ...result };
      }),
  );
}
