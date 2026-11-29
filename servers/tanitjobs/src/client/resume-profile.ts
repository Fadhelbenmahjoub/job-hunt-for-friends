// TanitJobs on-site resume: the sections that are plain forms (Interests, General, Professional, PresenceOnline).
// Like the experience list, each section's "Valider" posts every field of the form as multipart data.
import fs from "node:fs";
import path from "node:path";
import { CV_FILE_FR, RECEIPT_DIR, SITE } from "../config.js";
import {
  fieldOptions,
  fieldValue,
  fieldValues,
  htmlToLines,
  optionsForLabels,
  parseEditForm,
  serializeEditForm,
  skillsToHtml,
  type EditForm,
  type FormSection,
} from "../domain/editform.js";
import { AppError } from "../util/errors.js";
import { assertLoggedIn, httpRequest } from "./http.js";
import { getProfile } from "./tanit.js";

async function resumeId(explicit?: number): Promise<number> {
  if (explicit) return explicit;
  const profile = await getProfile();
  if (!profile.resume_id) throw new AppError("NOT_FOUND", "No TanitJobs resume id was found on the account.");
  return profile.resume_id;
}

export async function loadSection(section: FormSection, id: number): Promise<EditForm> {
  const response = await httpRequest(`${SITE.origin}/edit-resume/${section}/${id}`);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs ${section} editor returned ${response.status}.`);
  }
  assertLoggedIn(response.body, response.finalUrl);
  return parseEditForm(response.body, section);
}

async function postSection(
  section: FormSection,
  id: number,
  form: EditForm,
  overrides: Record<string, string | string[]>,
  files: Record<string, string> = {},
): Promise<string> {
  const data = new FormData();
  for (const part of serializeEditForm(form, overrides)) {
    const filePath = part.file ? files[part.name] : undefined;
    if (filePath) {
      data.append(part.name, new Blob([fs.readFileSync(filePath)], { type: "application/pdf" }), path.basename(filePath));
    } else if (part.file) {
      data.append(part.name, new Blob([]), "");
    } else {
      data.append(part.name, part.value);
    }
  }
  const response = await httpRequest(`${SITE.origin}/edit-resume/${section}/${id}`, { method: "POST", body: data });
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TanitJobs ${section} save returned ${response.status}.`);
  }
  return response.body;
}

/** The site's own validation message ("Veuillez saisir ..."), when it refused the post. */
function siteComplaint(body: string): string | null {
  return /Veuillez saisir votre '([^']+)'/.exec(body)?.[1] ?? null;
}

export interface ResumeProfile {
  resume_id: number;
  title: string | null;
  desired_salary: string | null;
  job_categories: string[];
  current_status: string | null;
  objective: string | null;
  phone: string | null;
  other_phone: string | null;
  location: string | null;
  skills: string[];
  languages: string[];
  links: Record<string, string>;
  /** Labels the site accepts, so the next call can use them. */
  available: { job_categories: string[]; languages: string[]; current_status: string[] };
}

const labelsOf = (form: EditForm, name: string, values: string[]): string[] =>
  fieldOptions(form, name)
    .filter((option) => values.includes(option.value))
    .map((option) => option.label);

export async function getResumeProfile(explicitId?: number): Promise<ResumeProfile> {
  const id = await resumeId(explicitId);
  const interests = await loadSection("Interests", id);
  const general = await loadSection("General", id);
  const professional = await loadSection("Professional", id);
  const online = await loadSection("PresenceOnline", id);
  const links: Record<string, string> = {};
  for (const field of online.fields) {
    if (field.name.endsWith("_link") && field.values[0]) links[field.name.replace(/_link$/, "").toLowerCase()] = field.values[0];
  }
  const statusOptions = fieldOptions(interests, "id_Resume_CurrentStatus");
  return {
    resume_id: id,
    title: fieldValue(interests, "Title") || null,
    desired_salary: fieldValue(interests, "salary") || null,
    job_categories: labelsOf(interests, "JobCategory[]", fieldValues(interests, "JobCategory[]")),
    current_status: labelsOf(interests, "id_Resume_CurrentStatus", fieldValues(interests, "id_Resume_CurrentStatus"))[0] ?? null,
    objective: fieldValue(general, "Objective")?.trim() || null,
    phone: fieldValue(general, "Phone") || null,
    other_phone: fieldValue(general, "OtherPhone") || null,
    location: fieldValue(general, "Location[City]") || null,
    skills: htmlToLines(fieldValue(professional, "Skills") ?? ""),
    languages: labelsOf(professional, "id_Job_Langue[]", fieldValues(professional, "id_Job_Langue[]")),
    links,
    available: {
      job_categories: fieldOptions(interests, "JobCategory[]").filter((o) => o.value).map((o) => o.label),
      languages: fieldOptions(professional, "id_Job_Langue[]").filter((o) => o.value).map((o) => o.label),
      current_status: statusOptions.filter((o) => o.value).map((o) => o.label),
    },
  };
}

export interface ResumeProfileChanges {
  title?: string;
  desired_salary?: number;
  job_categories?: string[];
  current_status?: string;
  objective?: string;
  skills?: string[];
  languages?: string[];
  links?: Record<string, string>;
}

interface SectionPlan {
  section: FormSection;
  overrides: Record<string, string | string[]>;
}

const LINK_FIELDS: Record<string, string> = {
  linkedin: "Linkedin_link",
  facebook: "Facebook_link",
  twitter: "Twitter_link",
  instagram: "Instagram_link",
  behance: "Behance_link",
  github: "GitHub_link",
  stackoverflow: "StackOverflow_link",
  youtube: "YouTube_link",
  blog: "Blog_link",
  website: "Website_link",
  other: "Other_link",
};

function planChanges(forms: Record<FormSection, EditForm>, changes: ResumeProfileChanges): SectionPlan[] {
  const plans: Record<FormSection, Record<string, string | string[]>> = { Interests: {}, General: {}, Professional: {}, PresenceOnline: {} };
  if (changes.title !== undefined) plans.Interests.Title = changes.title;
  if (changes.desired_salary !== undefined) plans.Interests.salary = String(changes.desired_salary);
  if (changes.job_categories !== undefined) {
    plans.Interests["JobCategory[]"] = optionsForLabels(fieldOptions(forms.Interests, "JobCategory[]"), changes.job_categories);
  }
  if (changes.current_status !== undefined) {
    plans.Interests.id_Resume_CurrentStatus = optionsForLabels(fieldOptions(forms.Interests, "id_Resume_CurrentStatus"), [changes.current_status])[0] ?? "";
  }
  if (changes.objective !== undefined) plans.General.Objective = changes.objective;
  if (changes.skills !== undefined) plans.Professional.Skills = skillsToHtml(changes.skills);
  if (changes.languages !== undefined) {
    plans.Professional["id_Job_Langue[]"] = optionsForLabels(fieldOptions(forms.Professional, "id_Job_Langue[]"), changes.languages);
  }
  for (const [key, url] of Object.entries(changes.links ?? {})) {
    const field = LINK_FIELDS[key.toLowerCase()];
    if (!field) throw new AppError("INVALID_INPUT", `Unknown link "${key}". Use: ${Object.keys(LINK_FIELDS).join(", ")}`);
    if (url && !/^https?:\/\//i.test(url)) throw new AppError("INVALID_INPUT", `"${key}" must be a full http(s) URL.`);
    plans.PresenceOnline[field] = url;
  }
  return (Object.entries(plans) as Array<[FormSection, Record<string, string | string[]>]>)
    .filter(([, overrides]) => Object.keys(overrides).length > 0)
    .map(([section, overrides]) => ({ section, overrides }));
}

const sameValues = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]);

export async function updateResumeProfile(
  changes: ResumeProfileChanges,
  options: { resumeId?: number; confirm: boolean; cvPath?: string },
): Promise<{ ok: boolean; dry_run: boolean; sections: string[]; before: ResumeProfile; after?: ResumeProfile; backup?: string }> {
  const id = await resumeId(options.resumeId);
  const before = await getResumeProfile(id);
  const forms = {
    Interests: await loadSection("Interests", id),
    General: await loadSection("General", id),
    Professional: await loadSection("Professional", id),
    PresenceOnline: await loadSection("PresenceOnline", id),
  };
  const plans = planChanges(forms, changes);
  const sections = plans.map((plan) => plan.section);
  if (!options.confirm) return { ok: true, dry_run: true, sections, before };

  fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  const backup = path.join(RECEIPT_DIR, `resume-profile-before-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backup, JSON.stringify(before, null, 2), "utf8");

  for (const plan of plans) {
    // The Professional page refuses to save without a CV file in the same post ("Télécharger le CV"), so the
    // current French CV (the file already on the site) goes along with it.
    const files: Record<string, string> = {};
    if (plan.section === "Professional") {
      const cv = options.cvPath ?? CV_FILE_FR;
      if (!fs.existsSync(cv)) {
        throw new AppError("INVALID_INPUT", `TanitJobs needs a CV file to save skills and languages, but ${cv} does not exist.`);
      }
      files.Resume = cv;
    }
    const body = await postSection(plan.section, id, forms[plan.section], plan.overrides, files);
    const complaint = siteComplaint(body);
    if (complaint) {
      throw new AppError("APPLICATION_REJECTED", `TanitJobs refused ${plan.section}: it wants "${complaint}". Backup: ${backup}`);
    }
  }
  // The site answers 200 even when it ignores a post: read every changed field back.
  for (const plan of plans) {
    const saved = await loadSection(plan.section, id);
    for (const [name, wanted] of Object.entries(plan.overrides)) {
      const got = fieldValues(saved, name);
      const expected = Array.isArray(wanted) ? wanted : [wanted];
      const normalise = (text: string) => text.replace(/\s+/g, " ").trim();
      const ok = Array.isArray(wanted)
        ? sameValues(got, expected)
        : normalise(got[0] ?? "") === normalise(expected[0] ?? "");
      if (!ok) {
        throw new AppError("APPLICATION_REJECTED", `Not saved: ${plan.section} field ${name} reads back as "${(got[0] ?? "").slice(0, 80)}". Backup: ${backup}`);
      }
    }
  }
  return { ok: true, dry_run: false, sections, before, after: await getResumeProfile(id), backup };
}
