import { BROWSER_URL, cookieFile, envPath, paths, receiptDir, stateFile } from "job-application-core";

export const SITE = {
  origin: "https://www.emploitunisie.com",
  name: "Emploi Tunisie",
} as const;

export const SERVER = { name: "emploitunisie-mcp", version: "1.0.0" } as const;

export const LIMITS = {
  defaultPageSize: 25,
  maxPageSize: 75,
  maxDescriptionChars: 30_000,
} as const;

export const PATHS = {
  home: "/",
  search: "/recherche-jobs-tunisie",
  job: "/offre-emploi-tunisie",
  company: "/recruteur",
  login: "/login",
  profile: "/user/{uid}/profile/edit",
  register: "/inscription/candidat",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the EMPLOITUNISIE_* variables exist only for tests and overrides.
export const BROWSER = {
  url: envPath("EMPLOITUNISIE_BROWSER_URL", BROWSER_URL),
  tokenFile: envPath("EMPLOITUNISIE_BROWSER_TOKEN_FILE", paths.browserToken),
} as const;

export const COOKIE_FILE = envPath("EMPLOITUNISIE_COOKIE_FILE", cookieFile("emploitunisie"));
export const RECEIPT_DIR = envPath("EMPLOITUNISIE_RECEIPT_DIR", receiptDir("emploitunisie"));
export const TRACKER_FILE = envPath("EMPLOITUNISIE_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("EMPLOITUNISIE_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("EMPLOITUNISIE_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("EMPLOITUNISIE_CV_FILE_FR", paths.cvFrench);

/** Local id -> URL index: the site has no numeric-id route, so ids seen during
 * a search are remembered and can be used again later by the apply tools. */
export const JOB_INDEX = envPath("EMPLOITUNISIE_JOB_INDEX", stateFile("emploitunisie-job-index.json"));
