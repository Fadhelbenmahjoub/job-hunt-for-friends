import { cookieFile, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://tunisiejob.tn",
  name: "TunisieJob",
  description:
    "Tunisian job board (Django) with candidate accounts, in-site applications and an email/JSON-LD job feed.",
} as const;

export const SERVER = {
  name: "tunisiejob-mcp",
  version: "1.1.0",
} as const;

export const HTTP = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.7,ar;q=0.5",
  timeoutMs: 30_000,
  retries: 2,
  minGapMs: 250,
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxPage: 30,
  maxDescriptionChars: 30_000,
  maxCoverLetterChars: 8_000,
  minCoverLetterChars: 30,
  maxApplications: 100,
  maxSkills: 60,
} as const;

export const TTL = {
  search: 60_000,
  job: 120_000,
  applications: 30_000,
  profile: 30_000,
  applyForm: 15_000,
  options: 6 * 60 * 60_000,
} as const;

export const PATHS = {
  search: "/jobs/",
  job: (id: string) => `/jobs/${id}/`,
  apply: (id: string) => `/jobs/${id}/apply/`,
  applications: "/mes-candidatures/",
  dashboard: "/dashboard/candidate/",
  profile: "/profile/candidate/",
  login: "/login/",
  register: "/register/candidate/",
  locationsApi: "/accounts/api/tunisia-locations/",
  skillsApi: "/accounts/api/competences/",
  positionsApi: "/accounts/api/job-positions/",
  certificatesApi: "/accounts/api/certificates/",
} as const;

/** Apply form fields posted to /jobs/<id>/apply/. */
export const APPLY_FIELDS = {
  coverLetter: "cover_letter",
} as const;

/** Candidate profile scalar fields posted to /profile/candidate/. */
export const PROFILE_FIELDS = [
  "first_name",
  "last_name",
  "phone_country_code",
  "phone",
  "governorate",
  "location",
  "experience_years",
  "desired_position",
  "desired_salary",
  "availability",
] as const;

export const DEGREES = [
  "Baccalauréat",
  "BTS",
  "Licence",
  "Licence Professionnelle",
  "Master",
  "Master Professionnel",
  "Ingénieur",
  "Doctorat",
  "Autre",
] as const;

export const AVAILABILITY = {
  immediate: "Immédiate",
  "2_weeks": "Dans 2 semaines",
  "1_month": "Dans 1 mois",
  negotiable: "À négocier",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the TUNISIEJOB_* variables exist only for tests and overrides.
export const COOKIE_FILE = envPath("TUNISIEJOB_COOKIE_FILE", cookieFile("tunisiejob"));
export const RECEIPT_DIR = envPath("TUNISIEJOB_RECEIPT_DIR", receiptDir("tunisiejob"));
export const TRACKER_FILE = envPath("TUNISIEJOB_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("TUNISIEJOB_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("TUNISIEJOB_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("TUNISIEJOB_CV_FILE_FR", paths.cvFrench);
