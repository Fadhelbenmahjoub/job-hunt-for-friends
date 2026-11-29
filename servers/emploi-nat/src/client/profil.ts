import { AppError } from "../util/errors.js";
import { API, FIELD_LABELS, PATHS, SITE, type EditableField } from "../config.js";
import { api, clickButton, fillFieldByLabel, openPortal, readFormFields } from "./browser.js";
import {
  diffFields,
  parseMetiers,
  parseSoftSkills,
  pickInfoPerso,
  summariseMenu,
  type DesiredJob,
  type InfoPerso,
} from "../domain/parse.js";

export async function getInfoPerso(): Promise<InfoPerso> {
  const result = await api("GET", API.infoPerso);
  const info = pickInfoPerso(result.json);
  if (!info) {
    throw new AppError("PARSE_FAILED", "The profile API answered without a personal-information object.", {
      status: result.status,
    });
  }
  return info;
}

export async function getMenu(): Promise<ReturnType<typeof summariseMenu>> {
  const result = await api("GET", API.menu);
  return summariseMenu(result.json);
}

export async function getPreview(): Promise<{ status: number; raw: unknown }> {
  const result = await api("GET", API.preview);
  return { status: result.status, raw: result.json };
}

export async function getValidationStatus(): Promise<{ status: number; raw: unknown }> {
  const result = await api("GET", API.validationStatus);
  return { status: result.status, raw: result.json };
}

/** Desired trades ("emplois souhaités") with the competences the site stored. */
export async function getDesiredJobs(): Promise<DesiredJob[]> {
  const result = await api("GET", API.metiers);
  return parseMetiers(result.json);
}

/** Soft skills, with their labels resolved from the site's own catalogue. */
export async function getSoftSkills(): Promise<Array<{ id: string; label: string | null }>> {
  const mine = await api("GET", API.softSkills);
  let catalog: unknown = null;
  try {
    catalog = (await api("GET", API.softSkillCatalog)).json;
  } catch {
    catalog = null;
  }
  return parseSoftSkills(mine.json, catalog);
}

export interface UpdateAddressArgs {
  fields: Partial<Record<EditableField, string>>;
  dry_run?: boolean;
}

/**
 * Change the personal-information block (address, postcode, locality, observation).
 *
 * The site saves this step when its own "Continuer" button is pressed, and the save
 * runs an invisible captcha from the page. So the write is done by filling the real
 * form and pressing the button — never by posting to the API directly — and the
 * result is proved by reading the API back afterwards.
 */
export async function updateProfile(args: UpdateAddressArgs): Promise<Record<string, unknown>> {
  const changes = Object.entries(args.fields).filter(([, value]) => typeof value === "string") as Array<[EditableField, string]>;
  if (changes.length === 0) {
    throw new AppError("INVALID_INPUT", `Give at least one field: ${Object.keys(FIELD_LABELS).join(", ")}.`);
  }
  for (const [field, value] of changes) {
    if (!(field in FIELD_LABELS)) {
      throw new AppError("INVALID_INPUT", `Field "${field}" is not editable by this server.`);
    }
    if (value.length > 200) {
      throw new AppError("INVALID_INPUT", `Field "${field}" is too long (maximum 200 characters).`);
    }
  }

  await openPortal(PATHS.profilEdit("info_perso"), 5000);
  const before = await getInfoPerso();
  const formBefore = await readFormFields();

  const written: Record<string, string> = {};
  for (const [field, value] of changes) {
    written[field] = await fillFieldByLabel(FIELD_LABELS[field], value);
  }
  const formAfter = await readFormFields();
  const planned = diffFields(
    Object.fromEntries(changes.map(([field]) => [field, String((before as unknown as Record<string, unknown>)[field] ?? "")])),
    written,
  );

  if (args.dry_run !== false) {
    return {
      ok: true,
      dry_run: true,
      url: `${SITE.origin}${PATHS.profilEdit("info_perso")}`,
      before: { adresse: before.adresse, code_postal: before.code_postal, localite: before.localite, observation: before.observation },
      would_change: planned,
      form_before: formBefore,
      form_after: formAfter,
      note: "Nothing was saved. The site saves this step with its own Continuer button; call again with dry_run: false after the human approved these values.",
    };
  }

  const clicked = await clickButton(/^continuer$/i);
  if (!clicked) throw new AppError("UNSUPPORTED", "The profile form has no Continuer button; nothing was saved.");
  await new Promise((resolve) => setTimeout(resolve, 5000));

  const after = await getInfoPerso();
  const actual = diffFields(
    {
      adresse: String(before.adresse ?? ""),
      code_postal: String(before.code_postal ?? ""),
      localite: String(before.localite ?? ""),
      observation: String(before.observation ?? ""),
    },
    {
      adresse: String(after.adresse ?? ""),
      code_postal: String(after.code_postal ?? ""),
      localite: String(after.localite ?? ""),
      observation: String(after.observation ?? ""),
    },
  );
  const missing = changes.filter(([field]) => String((after as unknown as Record<string, unknown>)[field] ?? "") !== written[field]);
  if (missing.length > 0) {
    throw new AppError(
      "APPLICATION_REJECTED",
      "The portal did not keep every change; read the form and try again. Nothing was invented.",
      { expected: written, after: { adresse: after.adresse, code_postal: after.code_postal, localite: after.localite }, not_saved: missing.map(([field]) => field) },
    );
  }
  return {
    ok: true,
    dry_run: false,
    url: `${SITE.origin}${PATHS.profilEdit("info_perso")}`,
    changed: actual,
    after: { adresse: after.adresse, code_postal: after.code_postal, localite: after.localite, observation: after.observation },
    cin_file: after.cin_fichier,
    note: "Saved through the site's own form. The profile needs a new validation on the portal after a change.",
  };
}
