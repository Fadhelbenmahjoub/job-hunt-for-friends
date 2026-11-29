import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LIMITS } from "../config.js";
import {
  createCoverLetter,
  getForm,
  getProfile,
  listCoverLetters,
  listDocuments,
  setMainCv,
  submitForm,
  uploadDocument,
  type ProfileSection,
} from "../client/keejob.js";
import { runTool } from "./helpers.js";

const section = z.enum([
  "personal",
  "professional",
  "degree",
  "experience",
  "language",
  "skill",
  "further",
  "document",
  "cover_letter",
]);

const overrides = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
);

export function registerProfileTools(server: McpServer): void {
  server.registerTool(
    "get_profile",
    {
      title: "Get Keejob profile and edit links",
      description: "Return the Keejob profile summary, completion percentage and section edit links.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => ({ ok: true, profile: await getProfile() })),
  );

  server.registerTool(
    "get_form",
    {
      title: "Inspect a Keejob profile/CV form",
      description:
        "Return the fields, current values and options for a Keejob profile section or document form.",
      inputSchema: {
        section,
        id: z.number().int().positive().optional().describe("Existing record ID to edit."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await getForm(args.section as ProfileSection, args.id);
        return { ok: true, url: result.url, form: result.form };
      }),
  );

  server.registerTool(
    "update_profile",
    {
      title: "Update a Keejob profile/CV section",
      description:
        "Submit a Keejob profile section form. Use get_form first to see field names and options. " +
        "Supports text, select, radio, checkbox and date fields.",
      inputSchema: {
        section,
        id: z.number().int().positive().optional(),
        fields: overrides,
        file_path: z.string().optional().describe("Optional file path for photo/document upload."),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await submitForm(
          args.section as ProfileSection,
          args.fields,
          args.id,
          args.file_path,
        );
        return { ok: result.ok, final_url: result.final_url, errors: result.errors };
      }),
  );

  server.registerTool(
    "list_documents",
    {
      title: "List Keejob CVs and documents",
      description: "Return uploaded Keejob documents, IDs, download URLs and main-CV status.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const docs = await listDocuments();
        return { ok: true, count: docs.length, documents: docs };
      }),
  );

  server.registerTool(
    "upload_document",
    {
      title: "Upload a Keejob CV/document",
      description: "Upload a local PDF/DOC file to Keejob documents and optionally set it as main CV.",
      inputSchema: {
        file_path: z.string().min(1),
        title: z.string().min(1).max(120),
        visibility: z.enum(["public", "private"]).default("public"),
        set_main_cv: z.boolean().default(false),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await uploadDocument({
          filePath: args.file_path,
          title: args.title,
          visibility: args.visibility,
          setMainCv: args.set_main_cv,
        });
        return result;
      }),
  );

  server.registerTool(
    "set_main_cv",
    {
      title: "Set the main Keejob CV",
      description: "Mark an existing Keejob document as the main CV.",
      inputSchema: {
        document_id: z.number().int().positive(),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const result = await setMainCv(args.document_id);
        return { ok: result.ok, document_id: args.document_id };
      }),
  );

  server.registerTool(
    "list_cover_letters",
    {
      title: "List Keejob cover letters",
      description: "Return saved cover letters and their IDs.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      runTool(async () => {
        const letters = await listCoverLetters();
        return { ok: true, count: letters.length, cover_letters: letters };
      }),
  );

  server.registerTool(
    "create_cover_letter",
    {
      title: "Create a Keejob cover letter",
      description: "Create a saved cover letter for reuse in applications.",
      inputSchema: {
        title: z.string().min(1).max(120),
        content: z.string().min(20).max(LIMITS.maxCoverLetterChars),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const letter = await createCoverLetter(args.title, args.content);
        return { ok: true, cover_letter: letter };
      }),
  );
}
