// TanitJobs on-site resume editor.
// /edit-resume/<Section>/<resumeId> keeps one whole list per section (Experience, Education) and its
// "Valider" button posts every entry back as multipart form data. We do the same, without the page.
import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import { RECEIPT_DIR, SITE } from "../config.js";
import { AppError } from "../util/errors.js";
import { assertLoggedIn, httpRequest } from "./http.js";
import { getProfile } from "./tanit.js";
import {
  parseResumeSection,
  type ResumeEntry,
  type ResumeSection,
  type ResumeSectionPage,
} from "../domain/parse.js";

/** Form field names the page's own script generates for each section. */
const FIELDS = {
  Experience: {
    root: "WorkExperience",
    title: "WE_JobTitle",
    org: "WE_Company",
    from: "WE_From",
    to: "WE_To",
    current: "WE_Iworkhere",
    description: "WE_Description",
  },
  Education: {
    root: "Education",
    title: "ED_DegreeSpecialty",
    org: "ED_UniversityInstitution",
    from: "ED_From",
    to: "ED_To",
    current: "WE_Istudyhere",
    description: null,
  },
} as const;

async function resolveResumeId(resumeId?: number): Promise<number> {
  if (resumeId) return resumeId;
  const profile = await getProfile();
  if (!profile.resume_id) throw new AppError("NOT_FOUND", "No TanitJobs resume id was found on the account.");
  return profile.resume_id;
}

function sectionUrl(section: ResumeSection, resumeId: number): string {
  return `${SITE.origin}/edit-resume/${section}/${resumeId}`;
}

export async function getResumeSection(
  section: ResumeSection,
  resumeId?: number,
): Promise<ResumeSectionPage & { resume_id: number }> {
  const id = await resolveResumeId(resumeId);
  const response = await httpRequest(sectionUrl(section, id));
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs ${section} editor returned ${response.status}.`);
  }
  assertLoggedIn(response.body, response.finalUrl);
  if (/n.(?:ê|e)tes pas le propri(?:é|e)taire/i.test(response.body)) {
    throw new AppError("NOT_FOUND", `TanitJobs resume ${id} does not belong to this account.`);
  }
  return { resume_id: id, ...parseResumeSection(response.body, section) };
}

/** Normalise "2026-2", "02/2026" or "01/02/2026" to "2026-02"; "" stays "". */
export function toMonth(value: string): string {
  const text = value.trim();
  if (!text) return "";
  let match = /^(\d{4})-(\d{1,2})$/.exec(text);
  if (match) return `${match[1]}-${match[2].padStart(2, "0")}`;
  match = /^(\d{1,2})\/(\d{4})$/.exec(text);
  if (match) return `${match[2]}-${match[1].padStart(2, "0")}`;
  match = /^\d{1,2}\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (match) return `${match[2]}-${match[1].padStart(2, "0")}`;
  throw new AppError("INVALID_INPUT", `Unrecognised date "${value}". Use YYYY-MM.`);
}

/** "2026-02" becomes the "01/02/2026" the form posts. */
function toSiteDate(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  return match ? `01/${match[2]}/${match[1]}` : "";
}

/** The site may store entities or change line breaks; compare what a reader would see. */
function normalizeText(value: string): string {
  return cheerio.load(`<p>${value}</p>`).text().replace(/\s+/g, " ").trim();
}

function firstMismatch(wanted: ResumeEntry[], actual: ResumeEntry[]): string | null {
  if (wanted.length !== actual.length) return `${actual.length} entries read back, ${wanted.length} sent`;
  for (let i = 0; i < wanted.length; i += 1) {
    // A current entry posts today's date as its end; the site keeps it, so do not compare it.
    const keys = wanted[i].current
      ? (["title", "org", "from", "description"] as const)
      : (["title", "org", "from", "to", "description"] as const);
    for (const key of keys) {
      if (normalizeText(wanted[i][key]) !== normalizeText(actual[i][key])) {
        return `entry ${i + 1} ${key}: sent "${wanted[i][key].slice(0, 60)}", got "${actual[i][key].slice(0, 60)}"`;
      }
    }
    if (wanted[i].current !== actual[i].current) return `entry ${i + 1} current flag differs`;
  }
  return null;
}

function todaySiteDate(): string {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
}

export interface SaveSectionResult {
  ok: boolean;
  dry_run: boolean;
  section: ResumeSection;
  resume_id: number;
  before: ResumeEntry[];
  after: ResumeEntry[];
  backup?: string;
}

export async function saveResumeSection(
  section: ResumeSection,
  entries: ResumeEntry[],
  options: { resumeId?: number; confirm: boolean },
): Promise<SaveSectionResult> {
  const current = await getResumeSection(section, options.resumeId);
  const fields = FIELDS[section];
  const after = entries.map((entry) => ({
    ...entry,
    from: toMonth(entry.from),
    to: entry.current ? "" : toMonth(entry.to),
    description: fields.description ? entry.description : "",
  }));
  if (!options.confirm) {
    return { ok: true, dry_run: true, section, resume_id: current.resume_id, before: current.entries, after };
  }
  if (!current.base.some(([name]) => name === "form_token")) {
    throw new AppError("PARSE_FAILED", `TanitJobs ${section} editor has no form_token.`);
  }

  // Keep the old list before overwriting it; private data stays in the workspace, never in the repo.
  fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = path.join(RECEIPT_DIR, `resume-${section.toLowerCase()}-before-${stamp}.json`);
  fs.writeFileSync(backup, JSON.stringify(current.entries, null, 2), "utf8");

  const data = new FormData();
  for (const [name, value] of current.base) data.append(name, value);
  after.forEach((entry, i) => {
    const n = i + 1;
    const key = (field: string) => `${fields.root}[${field}][${n}]`;
    data.append(key(fields.title), entry.title);
    data.append(key(fields.org), entry.org);
    data.append(key(fields.from), toSiteDate(entry.from));
    data.append(key(fields.to), entry.current ? todaySiteDate() : toSiteDate(entry.to));
    data.append(key(fields.current), entry.current ? "1" : "0");
    if (fields.description) data.append(key(fields.description), entry.description);
  });
  // The page always posts this empty hidden field last; without it the site ignores the list.
  data.append("action_add", "");

  const response = await httpRequest(sectionUrl(section, current.resume_id), { method: "POST", body: data });
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs ${section} save returned ${response.status}.`);
  }

  // Never trust the response: read the list back and compare.
  const verified = await getResumeSection(section, current.resume_id);
  const mismatch = firstMismatch(after, verified.entries);
  if (mismatch) {
    throw new AppError(
      "APPLICATION_REJECTED",
      `Not saved: TanitJobs answered ${response.status} but the list read back differs (${mismatch}). Backup: ${backup}`,
    );
  }
  return {
    ok: true,
    dry_run: false,
    section,
    resume_id: current.resume_id,
    before: current.entries,
    after: verified.entries,
    backup,
  };
}
