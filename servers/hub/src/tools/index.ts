import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CV_DIR, DATA_DIR, DOCUMENTS_DIR, FILES, LIMITS, MANUAL_CHANNELS, WORKSPACE_DIR } from "../config.js";
import {
  applicationStats,
  collectApplications,
  filterApplications,
  findApplications,
  recordApplication,
  trackerApplicationRecords,
} from "../domain/applications.js";
import { DOCUMENT_KINDS, listDocuments } from "../domain/documents.js";
import { coverLetterContext, externalApply, saveCoverLetter } from "../domain/external.js";
import { loadRegistry, runDoctor } from "../domain/health.js";
import { OBSERVABLE_PORTALS, observePortalApplications } from "../domain/observe.js";
import { getProfile } from "../domain/profile.js";
import { getTracker, upcomingDeadlines } from "../domain/tracker.js";
import { clampInt, runTool } from "./helpers.js";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_workspace_info",
    {
      title: "Get the job-hunt workspace map",
      description:
        "Return where everything lives (workspace, private data, CVs, diplomas), the registry of portal MCP servers and the rules every agent must follow. Call this first in a new session.",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    async () =>
      runTool(async () => ({
        ok: true,
        workspace: WORKSPACE_DIR,
        instructions: `${WORKSPACE_DIR}\\AGENTS.md`,
        data: {
          root: DATA_DIR,
          tracker: FILES.tracker,
          profile: FILES.profile,
          receipts: FILES.receiptsRoot,
          sessions: FILES.sessionsRoot,
          vault: FILES.vault,
        },
        documents: DOCUMENTS_DIR,
        cv: CV_DIR,
        servers: loadRegistry(),
        rules: [
          "Applying is irreversible: call find_application before any apply tool and never apply twice to the same role.",
          "Every application needs a receipt and a tracker row. Portal servers write both; use record_application for email, careers-page and public-sector applications.",
          "Never print, copy or commit cookie values, passwords, OTP codes or the vault.",
          "Do not bypass Cloudflare, CAPTCHA or OTP: the human solves them in the controlled browser.",
          "Email applications are sent from the candidate's own mailbox only after the human approves the exact text and recipient.",
        ],
      })),
  );

  server.registerTool(
    "doctor",
    {
      title: "Check the health of the whole workspace",
      description:
        "Check data files, CVs, session cookie files (names and age only, never values), server builds and the browser controller. Returns ok/warn/fail per check with the fix for each failure.",
      inputSchema: {
        check_browser: z.boolean().optional().describe("Also ping the browser controller (default true)."),
      },
      annotations: READ_ONLY,
    },
    async ({ check_browser }) => runTool(async () => runDoctor({ checkBrowser: check_browser })),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get candidate profile fields for form filling",
      description:
        "Return the candidate's identity, contact, education, languages and preferences as field/value pairs. Identity numbers (CIN, passport, tax code) are hidden unless include_sensitive is true; ask for them only when a form field needs them.",
      inputSchema: {
        section: z.string().optional().describe("Filter by section name, e.g. education, contact, identity."),
        field: z.string().optional().describe("Filter by field name, e.g. phone, address, average."),
        include_sensitive: z.boolean().optional().describe("Reveal CIN, passport and tax-code numbers (default false)."),
      },
      annotations: READ_ONLY,
    },
    async ({ section, field, include_sensitive }) =>
      runTool(async () => ({ ok: true, ...getProfile({ section, field, includeSensitive: include_sensitive }) })),
  );

  server.registerTool(
    "list_documents",
    {
      title: "List diplomas, ID scans, certificates and CVs",
      description:
        "Return every uploadable document with its absolute path, kind and description, so the right file can be attached to an application. Reads the Education and Diplomas folder and the CV folders.",
      inputSchema: {
        kind: z.enum(DOCUMENT_KINDS).optional().describe("Only this kind of document."),
        query: z.string().optional().describe("Text to match in the file name or description."),
        with_hash: z.boolean().optional().describe("Include the SHA-256 of each file (default false)."),
      },
      annotations: READ_ONLY,
    },
    async ({ kind, query, with_hash }) =>
      runTool(async () => {
        const documents = listDocuments({ kind, query, withHash: with_hash });
        return {
          ok: true,
          total: documents.length,
          uncatalogued: documents.filter((document) => !document.catalogued).length,
          catalog: FILES.documentCatalog,
          documents,
        };
      }),
  );

  server.registerTool(
    "list_applications",
    {
      title: "List every application across all portals",
      description:
        "Return applications from every portal and manual channel (email, direct, public sector), newest first, read from the receipts folder.",
      inputSchema: {
        portal: z.string().optional().describe("Receipt folder name, e.g. tanitjobs, keejob, bayt, email, public-sector."),
        query: z.string().optional().describe("Match company, title, job id, url or location (accent-insensitive)."),
        since: z.string().optional().describe("Only applications on or after this ISO date, e.g. 2026-11-14."),
        limit: z.number().int().optional().describe(`Page size (default ${LIMITS.defaultPageSize}, max ${LIMITS.maxPageSize}).`),
        offset: z.number().int().optional().describe("Skip this many results (default 0)."),
      },
      annotations: READ_ONLY,
    },
    async ({ portal, query, since, limit, offset }) =>
      runTool(async () => {
        const matched = filterApplications(collectApplications(), { portal, query, since });
        const size = clampInt(limit ?? LIMITS.defaultPageSize, 1, LIMITS.maxPageSize);
        const start = clampInt(offset ?? 0, 0, Math.max(0, matched.length));
        return {
          ok: true,
          total: matched.length,
          offset: start,
          returned: Math.min(size, matched.length - start),
          applications: matched.slice(start, start + size),
        };
      }),
  );

  server.registerTool(
    "find_application",
    {
      title: "Check whether a job was already applied to",
      description:
        "Cross-portal duplicate check. Call it before any apply tool: the same employer often posts one role on several boards. Matches on url, job id, or company and title, and includes older applications that exist only in the hand-written tracker table (portal `tracker`).",
      inputSchema: {
        company: z.string().optional().describe("Employer name."),
        title: z.string().optional().describe("Job title."),
        url: z.string().optional().describe("Job URL."),
        job_id: z.string().optional().describe("Portal job id or reference."),
      },
      annotations: READ_ONLY,
    },
    async ({ company, title, url, job_id }) =>
      runTool(async () => {
        const records = [...collectApplications(), ...trackerApplicationRecords()];
        const matches = findApplications(records, { company, title, url, job_id });
        const exact = matches.filter((match) => match.match !== "same company, different title");
        return {
          ok: true,
          already_applied: exact.length > 0,
          duplicate_risk: exact.length > 0,
          portals_touched: [...new Set(exact.map((match) => match.portal))],
          same_company_other_roles: matches.length - exact.length,
          matches,
        };
      }),
  );

  server.registerTool(
    "observe_portal_applications",
    {
      title: "Compare a portal's application list with the receipts",
      description:
        "Read-only reconciliation: asks one portal (tanitjobs, keejob, tunisiejob, bayt) what the account applied to and reports rows with no receipt, plus receipts the site no longer shows. It never writes anything.",
      inputSchema: {
        portal: z.enum(OBSERVABLE_PORTALS).describe("Portal whose application list should be read."),
      },
      annotations: READ_ONLY,
    },
    async ({ portal }) => runTool(() => observePortalApplications(portal)),
  );

  server.registerTool(
    "application_stats",
    {
      title: "Count applications by portal and day",
      description: "Return totals of recorded applications per portal and per day, optionally since a date.",
      inputSchema: {
        since: z.string().optional().describe("Only count applications on or after this ISO date."),
      },
      annotations: READ_ONLY,
    },
    async ({ since }) =>
      runTool(async () => ({ ok: true, ...applicationStats(filterApplications(collectApplications(), { since })) })),
  );

  server.registerTool(
    "get_tracker",
    {
      title: "Read the application tracker",
      description:
        "Return the hand-maintained tracker (public-sector concours details, follow-up links, parked applications) or one section of it.",
      inputSchema: {
        section: z.string().optional().describe("Return only sections whose title contains this text."),
      },
      annotations: READ_ONLY,
    },
    async ({ section }) => runTool(async () => ({ ok: true, ...getTracker({ section }) })),
  );

  server.registerTool(
    "upcoming_deadlines",
    {
      title: "List application deadlines from the tracker",
      description:
        "Return every deadline recorded in the tracker tables with days remaining, soonest first. Use it to see which concours are closing and which planned applications are still open.",
      inputSchema: {
        include_closed: z.boolean().optional().describe("Also return deadlines that have passed (default false)."),
      },
      annotations: READ_ONLY,
    },
    async ({ include_closed }) =>
      runTool(async () => {
        const deadlines = upcomingDeadlines({ includeClosed: include_closed });
        return { ok: true, total: deadlines.length, deadlines };
      }),
  );

  server.registerTool(
    "record_application",
    {
      title: "Record an application made outside the portal servers",
      description:
        "Write a JSON + TXT receipt and a tracker row for an application sent by email, through a company careers page or on a public-sector portal. Call it right after the application is really submitted. Refuses duplicates unless allow_duplicate is true. Portal servers (tanitjobs, keejob, bayt...) record their own applications: do not call this for them.",
      inputSchema: {
        channel: z.enum(MANUAL_CHANNELS).describe("How the application was sent."),
        company: z.string().min(1).describe("Employer or institution."),
        title: z.string().min(1).describe("Position applied for."),
        reference: z.string().optional().describe("Confirmation number, dossier number or job reference."),
        url: z.string().optional().describe("Job or portal URL."),
        location: z.string().optional().describe("Job location."),
        sent_to: z.string().optional().describe("Recipient address for email applications."),
        deadline: z.string().optional().describe("Application deadline, ISO date."),
        applied_at: z.string().optional().describe("When it was submitted, ISO date-time (default now)."),
        status: z.string().optional().describe("Status (default submitted)."),
        documents: z.array(z.string()).optional().describe("File names that were attached or uploaded."),
        notes: z.string().optional().describe("Anything worth remembering. Never passwords or OTP codes."),
        allow_duplicate: z.boolean().optional().describe("Record even if a matching application exists (default false)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => runTool(async () => ({ ok: true, ...recordApplication(args) })),
  );

  server.registerTool(
    "get_cover_letter_context",
    {
      title: "Get everything needed to write a cover letter",
      description:
        "Return the candidate's real background, recent letters as style examples and the writing rules for one job. Call it, write the letter yourself from these facts only, show it to the human, then save it with save_cover_letter and pass it to the portal's apply tool.",
      inputSchema: {
        company: z.string().min(1).describe("Employer name."),
        title: z.string().min(1).describe("Job title."),
        job_description: z.string().min(40).describe("The full job description text."),
        language: z.string().optional().describe("Language to write in, e.g. French, English, Arabic. Default: the posting's language."),
      },
      annotations: READ_ONLY,
    },
    async (args) => runTool(async () => ({ ok: true, ...coverLetterContext(args) })),
  );

  server.registerTool(
    "save_cover_letter",
    {
      title: "Save a finished cover letter",
      description:
        "Store an approved cover letter as a text file in the private data folder and return its path, so it can be attached or reused.",
      inputSchema: {
        company: z.string().min(1).describe("Employer name."),
        title: z.string().min(1).describe("Job title."),
        text: z.string().min(80).max(8000).describe("The final letter, plain text."),
        language: z.string().optional().describe("Language code, e.g. fr, en."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => runTool(async () => ({ ok: true, ...saveCoverLetter(args) })),
  );

  server.registerTool(
    "external_apply",
    {
      title: "Apply on an employer's own website",
      description:
        "For jobs whose Apply button leads to another site (company careers page, ATS form). Drives the visible controlled browser: fills the form from the given answers, uploads the CV and stops before submitting (dry run, the default). It reports the questions it cannot answer instead of guessing. With dry_run: false it submits, then writes a receipt and a tracker row. Cannot pass CAPTCHA or create accounts: the human does that in the browser window.",
      inputSchema: {
        url: z.string().url().describe("The employer's application page (https)."),
        company: z.string().min(1).describe("Employer name."),
        title: z.string().min(1).describe("Job title."),
        answers: z
          .array(z.object({ question_contains: z.string().min(1), answer: z.string() }))
          .optional()
          .describe("Answers for form fields, matched by a fragment of the field label, e.g. {question_contains: 'phone', answer: '+216...'}."),
        resume: z.string().optional().describe("english (default), french, compact, or an absolute file path."),
        photo: z
          .string()
          .optional()
          .describe("Photo for a profile-picture field. Defaults to the professional photo in the CV assets folder."),
        source: z.string().optional().describe("Where the job was found, e.g. indeed, keejob."),
        dry_run: z.boolean().optional().describe("Default true: fill but do not submit."),
        continue_tab: z
          .boolean()
          .optional()
          .describe("Continue on the tab as it is: skip navigation and fill only what is still empty (use after a reload or a captcha)."),
        new_tab: z
          .boolean()
          .optional()
          .describe("Default true: open the application in its own tab so no other browser tool can wipe a filled form."),
        submit_only: z
          .boolean()
          .optional()
          .describe("Click the final submit button on the already-filled page without refilling; use after the human solved a captcha."),
        max_steps: z.number().int().min(1).max(20).optional().describe("Maximum form pages to walk (default 12)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, ...(await externalApply(args)) })),
  );
}
