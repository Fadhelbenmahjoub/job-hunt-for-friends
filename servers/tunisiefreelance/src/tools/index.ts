import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { appendApplicationRow, findReceiptsForJob, nowIso, writeReceipt } from "job-application-core";
import { z } from "zod";
import { authed, publicGet } from "../client/api.js";
import { API, BROWSER, CATEGORIES, CURRENCIES, LIMITS, PORTAL, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import {
  buildApplyPayload,
  buildJobsQuery,
  mapAccount,
  mapApplications,
  mapJobCard,
  mapJobDetail,
} from "../domain/map.js";
import { AppError } from "../util/errors.js";
import { runTool } from "./helpers.js";

const READ = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;

/** Accept a slug or a /fr/jobs/<slug> URL. */
export function jobSlug(ref: string): string {
  const match = /\/jobs\/([^/?#]+)/.exec(ref.trim());
  const slug = match ? match[1] : ref.trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(slug)) {
    throw new AppError("INVALID_INPUT", `"${ref}" is not a job slug or URL. Use the slug or url from search_jobs.`);
  }
  return slug;
}

async function fetchJob(ref: string) {
  const payload = await publicGet<{ job?: unknown }>(API.jobBySlug(jobSlug(ref)));
  if (!payload.job) throw new AppError("NOT_FOUND", `No job found for "${ref}".`);
  return mapJobDetail(payload);
}

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get Tunisie Freelance session and how this server works",
      description: "Return whether the controlled browser is signed in, the account, and the rules of this server.",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => {
        let account: Record<string, unknown> | { logged_in: false; reason: string };
        try {
          account = mapAccount(await authed("GET", API.me));
        } catch (error) {
          account = { logged_in: false, reason: error instanceof AppError ? error.message : String(error) };
        }
        return {
          ok: true,
          site: SITE.origin,
          account,
          browser: BROWSER.url,
          notes: [
            "Searching and reading jobs needs no login. Account, applications and applying need the controlled browser signed in at tunisiefreelance.tn.",
            "This is a proposal marketplace: applying sends a cover letter and a rate, and costs units (units_cost on each job).",
            "Never paste the site's cookies into files: its refresh cookie is single-use and rotates, so only the live browser keeps it valid.",
          ],
        };
      }),
  );

  server.registerTool(
    "get_account",
    {
      title: "Get the signed-in account",
      description: "Return the signed-in Tunisie Freelance user. Fails with SESSION_EXPIRED when the browser is not signed in.",
      inputSchema: {},
      annotations: READ,
    },
    async () => runTool(async () => ({ ok: true, account: mapAccount(await authed("GET", API.me)) })),
  );

  server.registerTool(
    "search_jobs",
    {
      title: "Search Tunisie Freelance jobs",
      description: "Search open jobs (no login needed). Returns cards with slug, budget, units cost, client and proposal count.",
      inputSchema: {
        search: z.string().optional().describe("Keywords, e.g. react, laravel, python, wordpress."),
        category: z.string().optional().describe(`Exact category slug, e.g. ${CATEGORIES.slice(0, 3).join(", ")}.`),
        page: z.number().int().optional().describe("Page number (default 1)."),
        limit: z.number().int().optional().describe(`Page size (default ${LIMITS.defaultPageSize}, max ${LIMITS.maxPageSize}).`),
      },
      annotations: READ,
    },
    async (args) =>
      runTool(async () => {
        const payload = await publicGet<{ jobs?: unknown[]; pagination?: { total?: number; page?: number; pages?: number } }>(
          `${API.jobs}?${buildJobsQuery(args)}`,
        );
        const jobs = (payload.jobs ?? []).map(mapJobCard);
        return {
          ok: true,
          total: Number(payload.pagination?.total ?? jobs.length),
          page: Number(payload.pagination?.page ?? args.page ?? 1),
          pages: Number(payload.pagination?.pages ?? 1),
          cards: jobs,
        };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get one job with full description",
      description: "Return the full description, budget, screening questions, client history and whether you can apply.",
      inputSchema: { job: z.string().min(1).describe("Job slug or URL from search_jobs.") },
      annotations: READ,
    },
    async ({ job }) => runTool(async () => ({ ok: true, job: await fetchJob(job) })),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List your proposals",
      description: "Return the proposals you sent, with status and the proposed rate. Needs the signed-in browser.",
      inputSchema: {
        limit: z.number().int().optional().describe("Maximum results (default 20)."),
        page: z.number().int().optional().describe("Page number (default 1)."),
      },
      annotations: READ,
    },
    async ({ limit, page }) =>
      runTool(async () => {
        const query = new URLSearchParams({ limit: String(limit ?? 20), page: String(page ?? 1) });
        return { ok: true, ...mapApplications(await authed("GET", `${API.myApplications}?${query}`)) };
      }),
  );

  server.registerTool(
    "save_job",
    {
      title: "Save a job",
      description: "Bookmark a job on the site. Nothing is sent to the client. Needs the signed-in browser.",
      inputSchema: { job: z.string().min(1).describe("Job slug or URL.") },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ job }) =>
      runTool(async () => {
        const detail = await fetchJob(job);
        await authed("POST", API.saveJob(detail.id), {});
        return { ok: true, saved: true, job: { id: detail.id, title: detail.title } };
      }),
  );

  server.registerTool(
    "apply_job",
    {
      title: "Send a proposal for a job",
      description:
        "Send a proposal (cover letter + rate + delivery time). Dry run by default: it validates the job, shows the units it costs and the exact payload. With dry_run: false it submits, confirms the proposal appears in your list, then writes a receipt and a tracker row. Irreversible and spends units.",
      inputSchema: {
        job: z.string().min(1).describe("Job slug or URL."),
        cover_letter: z.string().min(LIMITS.minCoverLetterChars).max(LIMITS.maxCoverLetterChars).describe("Proposal text written for this job, in the job's language."),
        rate: z.number().positive().describe("Your price: the total for a fixed-price job, the hourly rate for an hourly job."),
        delivery_days: z.number().int().positive().max(365).describe("How many days you need (mapped to the site's duration enum: <=30 = less_than_one_month, <=90 = one_to_three_months, <=180 = three_to_six_months, else more_than_six_months)."),
        currency: z.enum(CURRENCIES).optional().describe("Default TND."),
        screening_answers: z.array(z.string()).optional().describe("One answer per screening question, in order."),
        dry_run: z.boolean().optional().describe("Default true. false submits the proposal."),
      },
      annotations: WRITE,
    },
    async (args) =>
      runTool(async () => {
        const job = await fetchJob(args.job);
        const earlier = findReceiptsForJob({ dir: RECEIPT_DIR, portal: PORTAL, jobId: job.id, jobUrl: job.url });
        if (earlier.length > 0) {
          throw new AppError("ALREADY_APPLIED", `A receipt already exists for "${job.title}".`, { receipt: earlier[0]._file });
        }
        if (!job.can_apply) throw new AppError("JOB_CLOSED", job.cannot_apply_reason ?? "This job cannot be applied to.");
        if (job.screening_questions.length > 0 && (args.screening_answers?.length ?? 0) !== job.screening_questions.length) {
          throw new AppError("MISSING_ANSWERS", "This job has screening questions. Answer each one, in order, with screening_answers.", {
            questions: job.screening_questions,
          });
        }
        const payload = buildApplyPayload({
          jobId: job.id,
          budgetType: job.budget_type,
          coverLetter: args.cover_letter,
          rate: args.rate,
          currency: args.currency ?? "TND",
          deliveryDays: args.delivery_days,
          screeningAnswers: args.screening_answers,
        });
        const summary = {
          job: { id: job.id, title: job.title, url: job.url, budget: job.budget, client: job.client },
          units_cost: job.units_cost,
          payload: { ...payload, coverLetter: `${payload.coverLetter.length} characters` },
        };
        if (args.dry_run !== false) {
          return {
            ok: true,
            status: "dry_run",
            ...summary,
            cover_letter: payload.coverLetter,
            note: "Nothing was sent. Call again with dry_run: false after the human approved this exact letter and rate. Applying spends units.",
          };
        }
        await authed("POST", API.applications, payload);
        // The response alone is not proof: the proposal must now be in the account's list.
        const mine = mapApplications(await authed("GET", `${API.myApplications}?limit=30&page=1`));
        const found = mine.applications.find((entry) => entry.job_id === job.id || entry.job_slug === job.slug);
        if (!found) {
          throw new AppError("APPLICATION_REJECTED", "Tunisie Freelance did not list the proposal after sending. Nothing was recorded.", { job: job.url });
        }
        const submittedAt = nowIso();
        const receipt = writeReceipt({
          dir: RECEIPT_DIR,
          portal: PORTAL,
          site: SITE.origin,
          job: { id: job.id, key: job.slug, title: job.title, company: job.client, location: null, url: job.url },
          application: {
            status: "submitted",
            submitted_at: submittedAt,
            verified_via: "applications/my",
            proposal_id: found.id,
            rate: payload.proposedRate,
            delivery_days: args.delivery_days,
            cover_letter: payload.coverLetter,
          },
          textLines: [`Submitted: ${submittedAt}`, `Rate: ${found.rate ?? args.rate}`, "", "Cover letter:", payload.coverLetter],
        });
        const tracker = appendApplicationRow({
          trackerPath: TRACKER_FILE,
          portal: "Tunisie Freelance",
          company: job.client ?? "",
          title: job.title,
          jobId: job.id,
          status: "submitted",
          receiptPath: receipt.json,
          appliedAt: submittedAt,
          url: job.url,
        });
        return {
          ok: true,
          status: "submitted",
          ...summary,
          receipt: { json: receipt.json, text: receipt.text },
          tracker: { appended: tracker.appended, ...(tracker.reason ? { reason: tracker.reason } : {}) },
        };
      }),
  );
}
