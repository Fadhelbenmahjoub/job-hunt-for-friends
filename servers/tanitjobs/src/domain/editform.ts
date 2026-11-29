// Pure parsing and serialising of the resume editor forms (/edit-resume/<Section>/<id>).
// Every section page is one <form id="editListingForm"> that posts all of its fields back.
import * as cheerio from "cheerio";
import { AppError } from "../util/errors.js";

export type FormSection = "Interests" | "General" | "Professional" | "PresenceOnline";

export interface FormOption {
  value: string;
  label: string;
  selected: boolean;
}

export interface EditField {
  name: string;
  kind: "text" | "hidden" | "textarea" | "select" | "select-multiple" | "checkbox" | "radio" | "file";
  /** Current value(s). Several for a multiple select. */
  values: string[];
  options?: FormOption[];
}

export interface EditForm {
  fields: EditField[];
}

export function parseEditForm(html: string, section: string): EditForm {
  const $ = cheerio.load(html);
  const form = $("#editListingForm");
  if (form.length === 0) throw new AppError("PARSE_FAILED", `TanitJobs ${section} editor form was not found.`);
  const fields: EditField[] = [];
  form.find("input, select, textarea").each((_, element) => {
    const node = $(element);
    const name = node.attr("name");
    if (!name) return;
    const tag = (element as unknown as { tagName: string }).tagName.toLowerCase();
    if (tag === "textarea") {
      fields.push({ name, kind: "textarea", values: [node.text()] });
      return;
    }
    if (tag === "select") {
      const options = node
        .find("option")
        .map((__, option) => ({
          value: $(option).attr("value") ?? $(option).text().trim(),
          label: $(option).text().replace(/\s+/g, " ").trim(),
          selected: $(option).attr("selected") !== undefined,
        }))
        .get();
      const multiple = node.attr("multiple") !== undefined;
      fields.push({
        name,
        kind: multiple ? "select-multiple" : "select",
        values: options.filter((option) => option.selected).map((option) => option.value),
        options,
      });
      return;
    }
    const type = (node.attr("type") ?? "text").toLowerCase();
    if (type === "button" || type === "submit" || type === "image" || type === "reset") return;
    if (type === "checkbox" || type === "radio") {
      fields.push({ name, kind: type, values: node.attr("checked") !== undefined ? [node.attr("value") ?? "on"] : [] });
      return;
    }
    if (type === "file") {
      fields.push({ name, kind: "file", values: [] });
      return;
    }
    fields.push({ name, kind: type === "hidden" ? "hidden" : "text", values: [node.attr("value") ?? ""] });
  });
  return { fields };
}

/** Parts to post, in document order, with `overrides` (field name -> new value(s)) applied. */
export function serializeEditForm(
  form: EditForm,
  overrides: Record<string, string | string[]> = {},
): Array<{ name: string; value: string; file?: true }> {
  const parts: Array<{ name: string; value: string; file?: true }> = [];
  for (const field of form.fields) {
    if (field.kind === "file") {
      parts.push({ name: field.name, value: "", file: true });
      continue;
    }
    const override = overrides[field.name];
    const values = override === undefined ? field.values : Array.isArray(override) ? override : [override];
    if (field.kind === "select" || field.kind === "text" || field.kind === "hidden" || field.kind === "textarea") {
      parts.push({ name: field.name, value: values[0] ?? "" });
    } else {
      for (const value of values) parts.push({ name: field.name, value });
    }
  }
  return parts;
}

export function fieldValue(form: EditForm, name: string): string | undefined {
  return form.fields.find((field) => field.name === name)?.values[0];
}

export function fieldValues(form: EditForm, name: string): string[] {
  return form.fields.find((field) => field.name === name)?.values ?? [];
}

export function fieldOptions(form: EditForm, name: string): FormOption[] {
  return form.fields.find((field) => field.name === name)?.options ?? [];
}

/** Match labels the human typed to option values, ignoring case and accents. Unknown labels are an error. */
export function optionsForLabels(options: FormOption[], labels: string[]): string[] {
  const norm = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  return labels.map((label) => {
    const hit = options.find((option) => option.value && norm(option.label) === norm(label));
    if (!hit) {
      throw new AppError("INVALID_INPUT", `"${label}" is not an option. Use one of: ${options.filter((o) => o.value).map((o) => o.label).join(", ")}`);
    }
    return hit.value;
  });
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One paragraph per line, as the site's rich-text box stores skills. */
export function skillsToHtml(lines: string[]): string {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

export function htmlToLines(html: string): string[] {
  const broken = html.replace(/<\/(p|li|div|h[1-6])>/gi, "\n").replace(/<br\s*\/?>/gi, "\n");
  return cheerio
    .load(`<div>${broken}</div>`)("div")
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
