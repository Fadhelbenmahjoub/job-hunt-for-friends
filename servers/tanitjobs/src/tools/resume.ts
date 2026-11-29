import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getResumeSection, saveResumeSection } from "../client/resume.js";
import { getResumeProfile, updateResumeProfile } from "../client/resume-profile.js";
import { runTool } from "./helpers.js";

const month = z.string().describe("Month as YYYY-MM.");

const experienceSchema = z.object({
  title: z.string().min(2).describe("Job title only, e.g. 'Ingénieur Logiciel'."),
  company: z.string().min(2).describe("Employer name only, e.g. 'Example Travel Co'."),
  from: month,
  to: z.string().default("").describe("End month YYYY-MM. Empty when current."),
  current: z.boolean().default(false),
  description: z.string().min(10).describe("What was done, in French, plain text."),
});

const educationSchema = z.object({
  degree: z.string().min(2).describe("Degree and specialty only, e.g. 'Génie Informatique'."),
  institution: z.string().min(2).describe("School or university only."),
  from: month,
  to: z.string().default("").describe("End month YYYY-MM. Empty when current."),
  current: z.boolean().default(false),
});

const common = {
  resume_id: z.number().int().positive().optional(),
  confirm: z.boolean().default(false).describe("false = dry run (default). true = save."),
};

const saveNote =
  "The site has no per-entry API: its Valider button posts the whole list, so this REPLACES the section. " +
  "Dry run unless confirm=true, showing before and after. On confirm it backs up the old list in the receipts folder, " +
  "posts the new one, reads it back and fails if it differs.";

export function registerResumeTools(server: McpServer): void {
  server.registerTool(
    "get_resume_profile",
    {
      title: "Read the TanitJobs on-site resume headline, objective, skills, languages and links",
      description:
        "Return the resume's headline, desired salary, job categories, availability status, objective, phones, skills, languages " +
        "and social links, plus the labels the site accepts for categories, languages and status. Use before update_resume_profile.",
      inputSchema: { resume_id: z.number().int().positive().optional() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => runTool(async () => ({ ok: true, profile: await getResumeProfile(args.resume_id) })),
  );

  server.registerTool(
    "update_resume_profile",
    {
      title: "Update the TanitJobs on-site resume headline, categories, objective, skills, languages and links",
      description:
        "Change any of: headline, desired salary (DT), job categories, availability status, objective, skills, languages, links. " +
        "Only the fields you pass change; each section is posted whole, as the site's Valider button does. Dry run unless confirm=true. " +
        "On confirm it backs up the old values in the receipts folder, posts, reads every changed field back and fails if one differs. " +
        "Use labels exactly as get_resume_profile lists them (case and accents ignored). Saving skills or languages also " +
        "re-uploads the current French CV, because the site refuses that section without a CV file.",
      inputSchema: {
        title: z.string().min(3).max(120).optional().describe("Headline shown to recruiters."),
        desired_salary: z.number().int().min(0).max(100_000).optional().describe("Minimum monthly salary in DT."),
        job_categories: z.array(z.string()).min(1).max(12).optional().describe("Replaces the selected categories, e.g. ['Informatique', 'Sécurité'] ."),
        current_status: z.string().optional().describe("One of the status labels from get_resume_profile."),
        objective: z.string().min(40).max(2000).optional().describe("The objective / motivation paragraph, French, plain text."),
        skills: z.array(z.string().min(2)).max(30).optional().describe("One line per group, e.g. 'Backend : Node.js, FastAPI'. Replaces the skills box."),
        languages: z.array(z.string()).min(1).optional().describe("Replaces the languages, e.g. ['Français', 'Anglais', 'Arabe']."),
        links: z.record(z.string(), z.string()).optional().describe("linkedin, github, website, blog... -> full URL. Empty string clears one."),
        resume_id: z.number().int().positive().optional(),
        confirm: z.boolean().default(false).describe("false = dry run (default). true = save."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ resume_id, confirm, ...changes }) =>
      runTool(() => updateResumeProfile(changes, { resumeId: resume_id, confirm })),
  );

  server.registerTool(
    "get_resume",
    {
      title: "Read the TanitJobs on-site resume lists",
      description:
        "Return the experience and education entries stored in the TanitJobs on-site resume, as the site holds them (months as YYYY-MM).",
      inputSchema: { resume_id: z.number().int().positive().optional() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(async () => {
        const experience = await getResumeSection("Experience", args.resume_id);
        const education = await getResumeSection("Education", experience.resume_id);
        return {
          ok: true,
          resume_id: experience.resume_id,
          experience: experience.entries,
          education: education.entries,
        };
      }),
  );

  server.registerTool(
    "set_resume_experience",
    {
      title: "Replace the TanitJobs on-site resume experience list",
      description: `Replace the whole work-experience list of the on-site resume. ${saveNote}`,
      inputSchema: { entries: z.array(experienceSchema).min(1).max(30), ...common },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(() =>
        saveResumeSection(
          "Experience",
          args.entries.map((entry) => ({
            title: entry.title,
            org: entry.company,
            from: entry.from,
            to: entry.to,
            current: entry.current,
            description: entry.description,
          })),
          { resumeId: args.resume_id, confirm: args.confirm },
        ),
      ),
  );

  server.registerTool(
    "set_resume_education",
    {
      title: "Replace the TanitJobs on-site resume education list",
      description: `Replace the whole education list of the on-site resume. ${saveNote}`,
      inputSchema: { entries: z.array(educationSchema).min(1).max(20), ...common },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async (args) =>
      runTool(() =>
        saveResumeSection(
          "Education",
          args.entries.map((entry) => ({
            title: entry.degree,
            org: entry.institution,
            from: entry.from,
            to: entry.to,
            current: entry.current,
            description: "",
          })),
          { resumeId: args.resume_id, confirm: args.confirm },
        ),
      ),
  );
}
