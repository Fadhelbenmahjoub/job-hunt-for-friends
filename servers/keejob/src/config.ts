import { cookieFile, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://www.keejob.com",
  name: "Keejob",
  description: "Tunisian job board with candidate profiles, CV documents and direct applications.",
} as const;

export const SERVER = { name: "keejob-mcp", version: "1.0.0" } as const;

export const HTTP = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.7,ar;q=0.5",
  timeoutMs: 25_000,
  retries: 2,
  minGapMs: 250,
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxPage: 50,
  maxDescriptionChars: 30_000,
  maxContentChars: 20_000,
  maxCoverLetterChars: 8_000,
  maxDocuments: 8,
} as const;

export const TTL = {
  search: 60_000,
  job: 120_000,
  profile: 60_000,
  documents: 30_000,
  applications: 30_000,
  form: 30_000,
} as const;

export const PATHS = {
  search: "/offres-emploi/",
  job: "/offres-emploi",
  apply: "/offres-emploi",
  profileView: "/jobseeker/profile-view/",
  personal: "/jobseeker/profile/personal-informations/",
  professional: "/jobseeker/profile/professional-informations/",
  degree: "/jobseeker/profile/studies-and-degrees/degree/",
  experience: "/jobseeker/profile/experiences/experience/",
  language: "/jobseeker/profile/languages/language-skill/",
  skill: "/jobseeker/profile/skills/skill/",
  further: "/jobseeker/profile/further-informations/",
  documents: "/jobseeker/documents/other/",
  newDocument: "/jobseeker/documents/other/new/",
  coverLetters: "/jobseeker/documents/cover-letters/",
  newCoverLetter: "/jobseeker/documents/cover-letters/new/",
  applications: "/jobseeker/my-applications/",
  favorites: "/offres-emploi/favorite-jobs/",
  savedSearches: "/offres-emploi/saved-searches/",
  settings: "/jobseeker/account/settings/",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the KEEJOB_* variables exist only for tests and overrides.
export const COOKIE_FILE = envPath("KEEJOB_COOKIE_FILE", cookieFile("keejob"));
export const RECEIPT_DIR = envPath("KEEJOB_RECEIPT_DIR", receiptDir("keejob"));
export const TRACKER_FILE = envPath("KEEJOB_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("KEEJOB_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("KEEJOB_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("KEEJOB_CV_FILE_FR", paths.cvFrench);
