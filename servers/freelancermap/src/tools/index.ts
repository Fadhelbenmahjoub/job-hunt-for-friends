import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CONTRACT_TYPES, COOKIE_FILE, LIMITS, PATHS, RECEIPT_DIR, SITE } from "../config.js";
import {
  applyToProject,
  getAccount,
  getConversation,
  getProject,
  listConversations,
  listWatchlist,
  replyToConversation,
  saveProject,
  searchProjects,
} from "../client/freelancermap.js";
import { runTool } from "./helpers.js";

const READ = { readOnlyHint: true, openWorldHint: true } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;

export function registerAllTools(server: McpServer): void {
  server.registerTool(
    "get_site_info",
    {
      title: "Get freelancermap session, quota and route map",
      description:
        "Return whether the session is signed in, the membership, the remaining monthly applications, unread messages and the routes this server uses.",
      inputSchema: {},
      annotations: READ,
    },
    async () =>
      runTool(async () => ({
        ok: true,
        site: SITE.origin,
        account: await getAccount(),
        cookie_file: COOKIE_FILE,
        receipt_dir: RECEIPT_DIR,
        routes: { search: PATHS.search, project: "/project/{slug}", apply: PATHS.apiApply, messages: PATHS.apiConversations },
        notes: [
          "Basic membership allows a limited number of applications per month: spend them on the best matches.",
          "Projects are addressed by slug or URL, not by numeric id.",
          "Search returns 22 projects per page.",
          "Profile editing is not automated yet: use the edit_url from get_account in the browser.",
        ],
      })),
  );

  server.registerTool(
    "get_account",
    {
      title: "Get the freelancermap account and profile summary",
      description: "Return the signed-in user, membership, application quota, unread message count and profile summary.",
      inputSchema: {},
      annotations: READ,
    },
    async () => runTool(async () => ({ ok: true, account: await getAccount() })),
  );

  server.registerTool(
    "search_projects",
    {
      title: "Search freelance and contract projects",
      description:
        "Search freelancermap projects. Returns 22 cards per page with slug, url, company, location, contract type, remote share and whether you already applied.",
      inputSchema: {
        query: z.string().optional().describe("Keywords, e.g. react, python, devops, full stack."),
        remote: z.enum(["remote", "hybrid", "on_site"]).optional().describe("Work model filter."),
        contract_type: z.enum(CONTRACT_TYPES).optional().describe("contracting = freelance."),
        country_ids: z.array(z.number().int()).optional().describe("freelancermap country ids, e.g. 1 Germany, 2 Austria, 4 United Kingdom, 8 Italy."),
        sort: z.enum(["newest", "relevance"]).optional().describe("Default newest."),
        hide_applied: z.boolean().optional().describe("Leave out projects already applied to."),
        page: z.number().int().optional().describe(`Page number, 1-${LIMITS.maxPage} (default 1).`),
      },
      annotations: READ,
    },
    async (args) => runTool(async () => ({ ok: true, ...(await searchProjects(args)) })),
  );

  server.registerTool(
    "get_project",
    {
      title: "Get one project with full description",
      description:
        "Return the full description, skills, contact, start, duration and whether it can be applied to (with the reason when it cannot). Projects imported from a partner network (jobg8) also show their extra application questions, readable, with the choices each one accepts.",
      inputSchema: {
        project: z.string().min(1).describe("Project slug or URL from search_projects."),
      },
      annotations: READ,
    },
    async ({ project }) => runTool(async () => ({ ok: true, ...(await getProject(project)) })),
  );

  server.registerTool(
    "list_saved_projects",
    {
      title: "List the project watchlist",
      description: "Return the projects saved on the freelancermap watchlist.",
      inputSchema: {},
      annotations: READ,
    },
    async () => runTool(async () => ({ ok: true, ...(await listWatchlist()) })),
  );

  server.registerTool(
    "save_project",
    {
      title: "Save a project to the watchlist",
      description: "Add a project to the watchlist, optionally with a private note. Does nothing if it is already saved.",
      inputSchema: {
        project: z.string().min(1).describe("Project slug or URL."),
        note: z.string().max(1000).optional().describe("Private note stored with the entry."),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ project, note }) => runTool(async () => ({ ok: true, ...(await saveProject(project, note)) })),
  );

  server.registerTool(
    "list_messages",
    {
      title: "List conversations in the freelancermap mailbox",
      description: "Return mailbox conversations (recruiter replies, contact requests), newest first.",
      inputSchema: {
        unread_only: z.boolean().optional().describe("Only unread conversations."),
        with_messages: z.boolean().optional().describe("Include message texts (default false)."),
        limit: z.number().int().optional().describe(`Maximum conversations (default 20, max ${LIMITS.maxConversations}).`),
      },
      annotations: READ,
    },
    async (args) => runTool(async () => ({ ok: true, ...(await listConversations(args)) })),
  );

  server.registerTool(
    "get_message",
    {
      title: "Read one conversation",
      description: "Return every message of one conversation with the contact details the other side shared.",
      inputSchema: { conversation_id: z.number().int().describe("Conversation id from list_messages.") },
      annotations: READ,
    },
    async ({ conversation_id }) => runTool(async () => ({ ok: true, conversation: await getConversation(conversation_id) })),
  );

  server.registerTool(
    "reply_message",
    {
      title: "Reply to a conversation",
      description:
        "Reply to a recruiter. Dry run by default: it returns the exact text and recipient. Send for real only with dry_run: false after the human approved the text.",
      inputSchema: {
        conversation_id: z.number().int().describe("Conversation id from list_messages."),
        message: z.string().min(2).max(8000).describe("The reply text."),
        dry_run: z.boolean().optional().describe("Default true. false sends the message."),
      },
      annotations: WRITE,
    },
    async ({ conversation_id, message, dry_run }) =>
      runTool(async () => ({ ok: true, ...(await replyToConversation({ id: conversation_id, message, dry_run })) })),
  );

  server.registerTool(
    "apply_project",
    {
      title: "Apply to a project with a cover letter",
      description:
        "Apply to a project. Dry run by default: validates quota, duplicates and the letter, and returns exactly what would be sent. With dry_run: false it submits, confirms on the project page, then writes a receipt and a tracker row. Irreversible and uses one monthly application.",
      inputSchema: {
        project: z.string().min(1).describe("Project slug or URL."),
        cover_letter: z
          .string()
          .min(LIMITS.minCoverLetterChars)
          .max(LIMITS.maxCoverLetterChars)
          .describe("Application text written for this project, in the language of the posting."),
        profile_id: z.number().int().optional().describe("Profile to apply with (default: the first active profile)."),
        share_email: z.boolean().optional().describe("Share the account email with the poster (default true)."),
        share_phone: z.boolean().optional().describe("Share the account phone with the poster (default true)."),
        accept_data_privacy: z.boolean().optional().describe("Consent to the poster's data-privacy terms, when required."),
        dry_run: z.boolean().optional().describe("Default true. false submits the application."),
      },
      annotations: WRITE,
    },
    async (args) => runTool(async () => ({ ok: true, ...(await applyToProject(args)) })),
  );
}
