import { cookieFile, envPath, paths } from "job-application-core";

/**
 * The Tunisian national employment portal (ANETI / PAE).
 *
 * Two faces, one platform:
 * - `inscription.emploi.nat.tn` is the candidate space (Next.js). Its data comes
 *   from `back-inscription.emploi.nat.tn` with a JWT held in localStorage
 *   (`jwt_info`), so every account call runs inside the signed-in page.
 * - `www.emploi.nat.tn` is the public portal (PHP).
 */
export const SITE = {
  origin: "https://inscription.emploi.nat.tn",
  publicOrigin: "https://www.emploi.nat.tn",
  diagnosticOrigin: "https://diagnostic.emploi.nat.tn",
  name: "Emploi National (ANETI)",
  description: "ANETI candidate space and public employment portal.",
} as const;

export const BACK = {
  origin: "https://back-inscription.emploi.nat.tn",
  api: "/v2",
} as const;

export const SERVER = { name: "emploi-nat-mcp", version: "1.0.0" } as const;
export const PORTAL = "emploi-nat";

export const LIMITS = {
  maxTextChars: 20_000,
  maxFiles: 5,
  maxAddressChars: 200,
} as const;

/** Candidate-space routes (Next.js pages). */
export const PATHS = {
  profil: "/v4/modules/ce/page-profil",
  profilEdit: (section: string) => `/v4/modules/ce/page-profil-edit?section=${section}`,
  login: "/v3/modules/auth/page-login/ce",
} as const;

/** Back API routes, appended to BACK.api + "/v3/modules/chercheur-emploi/private". */
export const API = {
  infoPerso: "/v3/modules/chercheur-emploi/private/profil/info-personnelle",
  preview: "/v3/modules/chercheur-emploi/private/profil/preview",
  menu: "/v3/modules/chercheur-emploi/private/profil/menu-inscription",
  validationStatus: "/v3/modules/chercheur-emploi/private/profil/validation-status",
  etudes: "/v3/modules/chercheur-emploi/private/etude/list",
  langues: "/v3/modules/chercheur-emploi/private/langue/list",
  metiers: "/v3/modules/chercheur-emploi/private/metier/emploi",
  softSkills: "/v3/modules/chercheur-emploi/private/metier/soft-skills",
  softSkillCatalog: "/v3/modules/intra-module-v1/private/competence/select?type=savoir_etre",
  referentiel: (name: string) => `/v3/modules/referentiel/externe/${name}`,
} as const;

export const FILES = {
  /** Cookie jar kept for doctor; the account itself lives in the browser's localStorage. */
  cookies: envPath("EMPLOI_NAT_COOKIE_FILE", cookieFile(PORTAL)),
  receipts: paths.receiptsRoot,
  tracker: paths.tracker,
} as const;

/** Fields of the personal-information form this server may change. */
export const EDITABLE_FIELDS = ["adresse", "code_postal", "localite", "observation"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

/** French labels the form renders for those fields. */
export const FIELD_LABELS: Record<EditableField, string> = {
  adresse: "Adresse",
  code_postal: "Code Postal",
  localite: "Localité",
  observation: "Observations",
};
