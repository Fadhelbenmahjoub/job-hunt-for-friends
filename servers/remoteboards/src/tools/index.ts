import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fetchSources, getJob } from "../client/boards.js";
import { LIMITS, SOURCE_NAMES, SOURCES } from "../config.js";
import { dedupe, matchesQuery, sortNewestFirst, toCard, type SourceName } from "../domain/normalize.js";
import { AppError } from "../util/errors.js";
import { clampInt, runTool } from "./helpers.js";

const READ = { readOnlyHint: true, openWorldHint: true } as const;

const APPLY_HINT =
  "apply_url is the board's own listing page, not the employer's form (verified: Himalayas shows a Cloudflare check the human must pass, " +
  "Jobicy and Remote OK reveal the employer link only through their Apply button). Open it, click Apply, and give the employer or ATS " +
  "URL you land on to the hub's external_apply (dry run first); then record_application. " +
  "Check eligible_for_tunisia and the posting's own location rules first.";

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "List the remote job boards and their rules",
      description:
        "Return the boards this server reads (Himalayas, Jobicy, Remote OK, Arbeitnow), what each is good for, and the attribution each asks for. No login is involved.",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => ({
        ok: true,
        sources: SOURCE_NAMES.map((name) => ({
          source: name,
          site: SOURCES[name].site,
          attribution: SOURCES[name].attribution,
          notes: SOURCES[name].notes,
        })),
        notes: [
          "Read-only: nothing here applies for you. Postings link to the board and to an apply page.",
          "eligible_for_tunisia is true for worldwide jobs and jobs that list Tunisia, false for a country list that leaves Tunisia out, null when the posting does not say.",
          APPLY_HINT,
        ],
      })),
  );

  server.registerTool(
    "search_jobs",
    {
      title: "Search remote jobs across the public boards",
      description:
        "Search remote jobs on Himalayas, Jobicy, Remote OK and Arbeitnow at once, newest first, de-duplicated. By default it hides jobs that exclude Tunisia. One failing board is reported in `sources`, not as an error.",
      inputSchema: {
        query: z.string().optional().describe("Keywords, all must match, e.g. 'react node', 'python backend', 'laravel'."),
        sources: z
          .array(z.enum(["himalayas", "jobicy", "remoteok", "arbeitnow"]))
          .optional()
          .describe("Boards to search. Default: all four."),
        include_ineligible: z
          .boolean()
          .optional()
          .describe("Default false: jobs whose country list excludes Tunisia are hidden. true shows them."),
        remote_only: z.boolean().optional().describe("Default true. false also returns on-site jobs (Arbeitnow lists many)."),
        limit: z.number().int().optional().describe(`How many results (default ${LIMITS.defaultLimit}, max ${LIMITS.maxLimit}).`),
      },
      annotations: READ,
    },
    async (args) =>
      runTool(async () => {
        const sources = (args.sources?.length ? args.sources : SOURCE_NAMES) as SourceName[];
        const { jobs, reports } = await fetchSources(sources, { query: args.query, pages: 1 });
        if (reports.every((report) => !report.ok)) {
          throw new AppError("UPSTREAM_UNAVAILABLE", `No board answered: ${reports.map((r) => `${r.source}: ${r.error}`).join(" | ")}`);
        }
        const wantRemote = args.remote_only !== false;
        const showIneligible = args.include_ineligible === true;
        const cards = jobs
          .map(toCard)
          .filter((job) => matchesQuery(job, args.query))
          .filter((job) => !wantRemote || job.remote)
          .filter((job) => showIneligible || job.eligible_for_tunisia !== false);
        const merged = sortNewestFirst(dedupe(cards));
        const limit = clampInt(args.limit ?? LIMITS.defaultLimit, 1, LIMITS.maxLimit);
        return {
          ok: true,
          total: merged.length,
          count: Math.min(limit, merged.length),
          sources: reports,
          jobs: merged.slice(0, limit),
          attribution: sources.filter((name) => reports.find((r) => r.source === name)?.ok).map((name) => SOURCES[name].attribution),
          next: APPLY_HINT,
        };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get one remote job with its full description",
      description:
        "Return the full text of a job found by search_jobs, with its apply_url. Use the `id` exactly as search_jobs returned it.",
      inputSchema: { id: z.string().min(3).describe("Job id from search_jobs, e.g. 'jobicy:162678'.") },
      annotations: READ,
    },
    async ({ id }) =>
      runTool(async () => ({
        ok: true,
        job: await getJob(id),
        attribution: SOURCES[id.split(":", 1)[0] as SourceName]?.attribution ?? null,
        next: APPLY_HINT,
      })),
  );
}
