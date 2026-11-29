import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API, BROWSER, JOB_TYPES, LIMITS, SITE, WORK_MODES } from "../config.js";
import { api } from "../client/api.js";
import { buildSearchQuery, mapAccount, mapJobCard, mapJobDetail, mapProfile, mapTracker } from "../domain/map.js";
import { AppError } from "../util/errors.js";
import { runTool } from "./helpers.js";

const READ = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const jobId = z.string().uuid().describe("Job id from search_jobs.");

export async function getAccount(): Promise<Record<string, unknown>> {
  const account = mapAccount(await api("GET", API.self));
  if (!account.logged_in) throw new AppError("SESSION_EXPIRED", "CareerOS did not return the signed-in user.");
  return account;
}

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get CareerOS session and how this server works",
      description: "Return the signed-in account and the rules of this server. Fails with SESSION_EXPIRED when the controlled browser is not signed in.",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        account: await getAccount(),
        browser: BROWSER.url,
        notes: [
          "CareerOS lists jobs from many employers but does not take applications itself: each job has an apply_url (employer page) or an apply_email.",
          "To apply: hub external_apply (or an approved email), then mark_applied here so the CareerOS tracker stays true.",
          "All calls run inside the signed-in page of the controlled browser. Keep that window open.",
          "Search returns 20 jobs per page.",
        ],
      })),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get the CareerOS profile",
      description: "Return the profile summary, sections, completeness and who can see it.",
      inputSchema: {},
      annotations: READ,
    },
    async () => runTool(async () => ({ ok: true, profile: mapProfile(await api("GET", API.profile)) })),
  );

  server.registerTool(
    "search_jobs",
    {
      title: "Search the CareerOS job board",
      description:
        "Search jobs. Returns 20 cards per page with id, company, location, work mode, whether saved or applied, and the external apply link.",
      inputSchema: {
        query: z.string().optional().describe("Keywords, e.g. react, data engineer, devops."),
        work_mode: z.enum(WORK_MODES).optional().describe("Remote, Hybrid or On-Site."),
        job_type: z.enum(JOB_TYPES).optional().describe("Full-time, Part-time, Internship or Contract."),
        location: z.string().optional().describe("City or country, e.g. Germany, Paris."),
        saved_only: z.boolean().optional().describe("Only jobs from saved companies."),
        page: z.number().int().optional().describe(`Page number, 1-${LIMITS.maxPage} (default 1).`),
      },
      annotations: READ,
    },
    async (args) =>
      runTool(async () => {
        const result = await api<{ jobs?: unknown[]; total?: number }>("GET", `${API.search}?${buildSearchQuery(args)}`);
        const cards = (result.jobs ?? []).map(mapJobCard);
        const page = Math.max(1, Math.trunc(args.page ?? 1));
        const total = Number(result.total ?? cards.length);
        return { ok: true, total, page, page_size: LIMITS.pageSize, has_more: page * LIMITS.pageSize < total, cards };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get one job with full description and how to apply",
      description: "Return the full description, requirements, salary when published, the external apply link or email, and the steps to apply.",
      inputSchema: { job_id: jobId },
      annotations: READ,
    },
    async ({ job_id }) => runTool(async () => ({ ok: true, job: mapJobDetail(await api("GET", API.job(job_id))) })),
  );

  server.registerTool(
    "list_tracker",
    {
      title: "List the CareerOS application tracker",
      description: "Return the companies and jobs on the CareerOS tracker board with their status (saved, applied, interviewing...).",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => {
        const entries = mapTracker(await api("GET", API.tracker));
        return { ok: true, total: entries.length, entries };
      }),
  );

  server.registerTool(
    "save_job",
    {
      title: "Save or unsave a job on the tracker",
      description: "Add a job to the CareerOS tracker (saved = true, the default) or remove it (saved = false). Nothing is sent to the employer.",
      inputSchema: { job_id: jobId, saved: z.boolean().optional().describe("Default true. false removes the job from the tracker.") },
      annotations: WRITE,
    },
    async ({ job_id, saved }) =>
      runTool(async () => {
        const want = saved !== false;
        await api(want ? "POST" : "DELETE", want ? API.saveJob(job_id) : API.unsaveJob(job_id), want ? {} : undefined);
        const after = mapJobCard(await api("GET", API.job(job_id)));
        return { ok: true, job: { id: after.id, title: after.title, company: after.company }, saved: after.saved, confirmed: after.saved === want };
      }),
  );

  server.registerTool(
    "mark_applied",
    {
      title: "Mark a job as applied on the tracker",
      description:
        "Record on the CareerOS tracker that the application was made (applied = true) or undo it (applied = false). Call it only after the real application was submitted on the employer's site or by email. It sends nothing to the employer.",
      inputSchema: { job_id: jobId, applied: z.boolean().optional().describe("Default true.") },
      annotations: WRITE,
    },
    async ({ job_id, applied }) =>
      runTool(async () => {
        const want = applied !== false;
        await api("PUT", API.markApplied(job_id), { apply: want });
        const after = mapJobCard(await api("GET", API.job(job_id)));
        return { ok: true, job: { id: after.id, title: after.title, company: after.company }, applied: after.applied, confirmed: after.applied === want };
      }),
  );
}
