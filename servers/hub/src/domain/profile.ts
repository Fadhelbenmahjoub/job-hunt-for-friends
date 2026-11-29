import fs from "node:fs";
import { AppError } from "../util/errors.js";
import { FILES } from "../config.js";
import { parseTables, plainText, splitSections } from "../util/markdown.js";

export interface ProfileField {
  field: string;
  value: string;
  sensitive: boolean;
}

export interface ProfileSection {
  section: string;
  source: string;
  fields: ProfileField[];
}

export const HIDDEN = "[hidden - call again with include_sensitive: true when a form needs it]";

/** Identity numbers are only handed out on explicit request. */
const SENSITIVE_FIELD = /\b(cin|passport|tax code|code fiscal|certificate no|serial|toeic id)\b/i;
const NOT_SENSITIVE = /\b(issued|expiry|authority|image|copy|file)\b/i;

export function isSensitiveField(field: string): boolean {
  return SENSITIVE_FIELD.test(field) && !NOT_SENSITIVE.test(field);
}

/** Read every two-column table of a profile file as named sections. */
export function parseProfileMarkdown(markdown: string, source: string): ProfileSection[] {
  const sections: ProfileSection[] = [];
  for (const section of splitSections(markdown)) {
    const fields: ProfileField[] = [];
    for (const table of parseTables(section.body)) {
      if (table.headers.length !== 2) continue;
      for (const row of table.rows) {
        const field = plainText(row[0] ?? "");
        const value = plainText(row[1] ?? "");
        if (!field || !value) continue;
        fields.push({ field, value, sensitive: isSensitiveField(field) });
      }
    }
    if (fields.length > 0) {
      sections.push({ section: section.title.replace(/^\d+\.\s*/, ""), source, fields });
    }
  }
  return sections;
}

export function loadProfile(): ProfileSection[] {
  const sections: ProfileSection[] = [];
  for (const [source, file] of [
    ["applicant-profile.md", FILES.profile],
    ["PERSONAL_INFO_AND_DOCS.md", FILES.personalInfo],
  ] as const) {
    if (!fs.existsSync(file)) continue;
    sections.push(...parseProfileMarkdown(fs.readFileSync(file, "utf8"), source));
  }
  if (sections.length === 0) {
    throw new AppError("NOT_FOUND", `No profile file found. Expected ${FILES.profile}.`);
  }
  return sections;
}

export function maskSections(sections: ProfileSection[], includeSensitive: boolean): ProfileSection[] {
  if (includeSensitive) return sections;
  return sections.map((section) => ({
    ...section,
    fields: section.fields.map((field) => (field.sensitive ? { ...field, value: HIDDEN } : field)),
  }));
}

export function getProfile(args: { section?: string; field?: string; includeSensitive?: boolean }): {
  sections: ProfileSection[];
  section_names: string[];
} {
  const all = loadProfile();
  const sectionNeedle = args.section?.trim().toLowerCase();
  const fieldNeedle = args.field?.trim().toLowerCase();
  let sections = all;
  if (sectionNeedle) {
    sections = sections.filter((section) => section.section.toLowerCase().includes(sectionNeedle));
  }
  if (fieldNeedle) {
    sections = sections
      .map((section) => ({
        ...section,
        fields: section.fields.filter((field) => field.field.toLowerCase().includes(fieldNeedle)),
      }))
      .filter((section) => section.fields.length > 0);
  }
  return {
    sections: maskSections(sections, args.includeSensitive === true),
    section_names: [...new Set(all.map((section) => section.section))],
  };
}
