import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import { AppError } from "../util/errors.js";

export interface SelectOption {
  value: string;
  label: string;
  selected: boolean;
}

export interface FormField {
  name: string;
  type: string;
  value: string;
  required: boolean;
  checked: boolean;
  options?: SelectOption[];
  multiple?: boolean;
  label?: string;
}

export interface ParsedForm {
  action: string;
  method: string;
  enctype: string;
  csrf: string | null;
  fields: FormField[];
}

export type Overrides = Record<string, string | number | boolean | string[]>;

export interface ScreeningQuestion {
  /** Form field name, e.g. `screening_54`. */
  name: string;
  /** The recruiter's question, with the trailing required marker removed. */
  question: string;
  required: boolean;
  options: { value: string; label: string }[];
}

function clean(text: string | undefined | null): string {
  return (text ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function parseForm(html: string, baseUrl: string): ParsedForm {
  const $ = cheerio.load(html);
  let form = $("form").filter((_, el) => $(el).find('input[name="csrfmiddlewaretoken"]').length > 0).first();
  if (!form.length) {
    form = $("form").filter((_, el) => !($(el).attr("action") ?? "").includes("/offres-emploi/")).first();
  }
  if (!form.length) throw new AppError("PARSE_FAILED", "No editable form found on the Keejob page.");

  const action = new URL(form.attr("action") || baseUrl, baseUrl).toString();
  const method = (form.attr("method") || "POST").toUpperCase();
  const enctype = form.attr("enctype") || "application/x-www-form-urlencoded";
  const fields: FormField[] = [];
  let csrf: string | null = null;

  form.find("input,select,textarea").each((_, element) => {
    const el = $(element);
    const name = el.attr("name");
    if (!name) return;
    const tag = element.tagName.toLowerCase();
    const type = tag === "select" ? "select" : tag === "textarea" ? "textarea" : (el.attr("type") || "text").toLowerCase();
    const label = el.attr("id") ? clean($(`label[for="${el.attr("id")}"]`).text()) : "";
    if (type === "hidden" && name === "csrfmiddlewaretoken") {
      csrf = el.attr("value") ?? null;
    }
    if (type === "select") {
      const options: SelectOption[] = [];
      el.find("option").each((_, opt) => {
        options.push({
          value: $(opt).attr("value") ?? "",
          label: clean($(opt).text()),
          selected: $(opt).attr("selected") !== undefined,
        });
      });
      fields.push({
        name,
        type,
        value: options.find((o) => o.selected)?.value ?? "",
        required: el.attr("required") !== undefined,
        checked: false,
        options,
        multiple: el.attr("multiple") !== undefined,
        label,
      });
      return;
    }
    fields.push({
      name,
      type,
      value: type === "textarea" ? clean(el.text()) : (el.attr("value") ?? ""),
      required: el.attr("required") !== undefined,
      checked: el.attr("checked") !== undefined,
      label,
    });
  });

  return { action, method, enctype, csrf, fields };
}

function appendValue(data: FormData, name: string, value: string): void {
  data.append(name, value);
}

export function buildFormData(
  form: ParsedForm,
  overrides: Overrides = {},
  file?: { field: string; path: string },
): FormData {
  const data = new FormData();
  if (form.csrf) appendValue(data, "csrfmiddlewaretoken", form.csrf);
  const overrideNames = new Set(Object.keys(overrides));
  const handledBoolean = new Set<string>();

  for (const field of form.fields) {
    if (field.type === "hidden" && field.name === "csrfmiddlewaretoken") continue;
    const hasOverride = overrideNames.has(field.name);
    const override = overrides[field.name];

    if (field.type === "file") {
      continue;
    }

    if (field.type === "radio") {
      if (hasOverride) {
        if (String(override) === field.value) appendValue(data, field.name, field.value);
      } else if (field.checked) {
        appendValue(data, field.name, field.value);
      }
      continue;
    }

    if (field.type === "checkbox") {
      if (hasOverride) {
        if (Array.isArray(override)) {
          if (override.map(String).includes(field.value)) appendValue(data, field.name, field.value);
        } else if (override === true || override === "true" || override === "on") {
          if (!handledBoolean.has(field.name)) {
            appendValue(data, field.name, field.value || "on");
            handledBoolean.add(field.name);
          }
        }
      } else if (field.checked) {
        appendValue(data, field.name, field.value || "on");
      }
      continue;
    }

    if (field.type === "select") {
      if (hasOverride) {
        const values = Array.isArray(override) ? override : [override];
        for (const value of values) appendValue(data, field.name, String(value));
      } else {
        for (const option of field.options ?? []) {
          if (option.selected) appendValue(data, field.name, option.value);
        }
      }
      continue;
    }

    if (hasOverride) {
      const values = Array.isArray(override) ? override : [override];
      for (const value of values) appendValue(data, field.name, String(value));
    } else if (field.type !== "password" || field.value) {
      appendValue(data, field.name, field.value);
    }
  }

  for (const [name, value] of Object.entries(overrides)) {
    if (form.fields.some((field) => field.name === name)) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) appendValue(data, name, String(item));
  }

  if (file) {
    const buffer = fs.readFileSync(file.path);
    const ext = path.extname(file.path).toLowerCase();
    const mime =
      ext === ".pdf"
        ? "application/pdf"
        : ext === ".doc"
          ? "application/msword"
          : ext === ".docx"
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "application/octet-stream";
    data.append(file.field, new Blob([buffer], { type: mime }), path.basename(file.path));
  }

  return data;
}

/**
 * Recruiter screening questions on the apply page. They are mandatory radios with no default, so a POST
 * that omits them is silently re-rendered by Django; `apply_job` must know them before posting.
 * Markup: `<div><p class="jobseeker-form-label">1. Question ? <span>*</span></p> ... radios ...</div>`.
 */
export function parseScreeningQuestions(html: string): ScreeningQuestion[] {
  const $ = cheerio.load(html);
  const groups = new Map<string, ScreeningQuestion>();
  $("input[type='radio'][name^='screening_']").each((_, element) => {
    const el = $(element);
    const name = el.attr("name");
    if (!name) return;
    let group = groups.get(name);
    if (!group) {
      const container = el.closest("div").parent();
      const question = clean(container.find("p.jobseeker-form-label").first().text()).replace(/\s*\*\s*$/, "").trim();
      group = { name, question: question || name, required: el.attr("required") !== undefined, options: [] };
      groups.set(name, group);
    }
    const value = el.attr("value") ?? "";
    const label = clean(el.closest("label").text());
    group.options.push({ value, label: label || value });
  });
  return [...groups.values()];
}

/**
 * Sentences that read like a validation message. Used when Django re-renders the apply page without
 * using any container `formErrors` recognises, so the human still sees why the application was refused.
 */
export function errorSentences(html: string): string[] {
  const $ = cheerio.load(html);
  // Page furniture is not an error: the cookie banner says "Cookies essentiels Requis", which reads like a
  // validation message and once masked a successful application.
  $("script,style,nav,header,footer,[id*='cookie' i],[class*='cookie' i],[id*='consent' i],[class*='consent' i]").remove();
  const text = clean($("body").text() || $.root().text());
  const found: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const trimmed = sentence.trim();
    if (trimmed.length < 8 || trimmed.length > 300) continue;
    if (/cookie|personnaliser|accepter tout/i.test(trimmed)) continue;
    if (!/(obligatoire|requis|requise|invalide|erreur|déjà postulé|déjà candidaté|sélectionnez|choisissez)/i.test(trimmed)) continue;
    if (!found.includes(trimmed)) found.push(trimmed);
  }
  return found.slice(0, 6);
}

export function formErrors(html: string): string[] {
  const $ = cheerio.load(html);
  const errors: string[] = [];
  // Keejob renders validation messages in several ways ("Région: Ce champs est obligatoire."), so match
  // every error-looking container and keep only text that reads like a message, not a lone asterisk.
  $(".errorlist, .invalid-feedback, [class*='error'], [role='alert']").each((_, el) => {
    const text = clean($(el).text());
    if (text && text.length > 3 && text.length < 300 && !errors.includes(text)) errors.push(text);
  });
  return errors.slice(0, 10);
}

export function formFieldSummary(form: ParsedForm) {
  return {
    action: form.action,
    method: form.method,
    enctype: form.enctype,
    csrf: Boolean(form.csrf),
    fields: form.fields.map((field) => ({
      name: field.name,
      type: field.type,
      value: field.type === "file" ? "" : field.value,
      required: field.required,
      checked: field.checked,
      label: field.label,
      options: field.options,
    })),
  };
}
