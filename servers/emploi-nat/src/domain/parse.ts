/** Pure shape helpers for the ANETI candidate profile. No network, no files. */

export interface InfoPerso {
  id: string | null;
  adresse: string | null;
  code_postal: number | string | null;
  localite: string | null;
  observation: string | null;
  email: string | null;
  telephone: string | null;
  date_naissance: string | null;
  etatcivil: string | null;
  dalegation_naissance: string | null;
  dalegation_residence: string | null;
  imada_residence: string | null;
  handicap: boolean | null;
  permis: boolean | null;
  cin_fichier: string | null;
  isValid: boolean | null;
  updatedAt: string | null;
}

export interface ProfileSection {
  label: string;
  section: string;
  items: Array<{ id: string | null; label: string | null }>;
}

/** The API wraps every payload in `{ data: ... }`. */
export function unwrap(payload: unknown): unknown {
  if (payload && typeof payload === "object" && "data" in (payload as Record<string, unknown>)) {
    return (payload as Record<string, unknown>).data;
  }
  return payload;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return result ? result : null;
}

export function pickInfoPerso(payload: unknown): InfoPerso | null {
  const data = unwrap(payload);
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  // An empty object is not a profile: the API answers {} when the block does not exist.
  if (Object.keys(row).length === 0) return null;
  const bool = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);
  const num = (value: unknown): number | string | null =>
    typeof value === "number" || typeof value === "string" ? value : null;
  return {
    id: text(row._id),
    adresse: text(row.adresse),
    code_postal: num(row.code_postal),
    localite: text(row.localite),
    observation: text(row.observation),
    email: text(row.email),
    telephone: text(row.telephone),
    date_naissance: text(row.date_naissance),
    etatcivil: text(row.etatcivil),
    dalegation_naissance: text(row.dalegation_naissance),
    dalegation_residence: text(row.dalegation_residence),
    imada_residence: text(row.imada_residence),
    handicap: bool(row.handicap),
    permis: bool(row.permis),
    cin_fichier: text(row.cin_fichier),
    isValid: bool(row.isValid),
    updatedAt: text(row.updatedAt),
  };
}

/** `menu-inscription` lists every profile section and whether it has entries. */
export function summariseMenu(payload: unknown): { sections: ProfileSection[]; complete: boolean } {
  const data = unwrap(payload);
  const list = Array.isArray(data) ? data : [];
  const sections: ProfileSection[] = list.map((entry) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const items = Array.isArray(row.items) ? row.items : [];
    return {
      label: String(row.label ?? "").trim(),
      section: String(row.section ?? "").trim(),
      items: items.map((item) => {
        const value = (item ?? {}) as Record<string, unknown>;
        return { id: text(value.id), label: text(value.label) };
      }),
    };
  });
  const complete = sections.length > 0 && sections.every((section) => section.items.length > 0);
  return { sections, complete };
}

export interface FieldChange {
  field: string;
  before: string;
  after: string;
}
/** Only the fields whose value really changes, for the before/after the human sees. */
export function diffFields(before: Record<string, string>, after: Record<string, string>): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const [field, value] of Object.entries(after)) {
    const previous = before[field] ?? "";
    if (String(previous) !== String(value)) changes.push({ field, before: String(previous), after: String(value) });
  }
  return changes;
}

export interface DesiredJob {
  code: string | null;
  label: string | null;
  savoir_faire: string[];
  savoirs: string[];
  validated: boolean;
}

/**
 * `metier/emploi` answers `{ data: [[{...}]] }`: one inner array per desired
 * trade, each carrying the appellation and the competences the site stored.
 */
export function parseMetiers(payload: unknown): DesiredJob[] {
  const data = unwrap(payload);
  const groups = Array.isArray(data) ? data : [];
  const rows: unknown[] = [];
  for (const group of groups) {
    if (Array.isArray(group)) rows.push(...group);
    else rows.push(group);
  }
  return rows
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map((row) => ({
      code: text(row.appellation_code),
      label: text(row.appellation_label),
      savoir_faire: Array.isArray(row.competence_savoir_faire_labels) ? row.competence_savoir_faire_labels.map(String) : [],
      savoirs: Array.isArray(row.competence_savoir_labels) ? row.competence_savoir_labels.map(String) : [],
      validated: row.is_validated === true,
    }))
    .filter((job) => Boolean(job.label));
}

/** Soft skills are stored as catalogue ids; map them with the reference list. */
export function parseSoftSkills(payload: unknown, catalog: unknown): Array<{ id: string; label: string | null }> {
  const data = unwrap(payload);
  const ids = (Array.isArray(data) ? data : [])
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object") {
        const row = entry as Record<string, unknown>;
        return text(row.key ?? row._id ?? row.id);
      }
      return null;
    })
    .filter((id): id is string => Boolean(id));
  const labels = new Map<string, string>();
  const wrapper = unwrap(catalog) as Record<string, unknown> | null;
  const items = wrapper && Array.isArray(wrapper.items) ? wrapper.items : Array.isArray(wrapper) ? wrapper : [];
  for (const item of items) {
    const row = (item ?? {}) as Record<string, unknown>;
    const key = text(row.key ?? row._id);
    const value = text(row.value ?? row.label ?? row.name);
    if (key && value) labels.set(key, value);
  }
  return ids.map((id) => ({ id, label: labels.get(id) ?? null }));
}
