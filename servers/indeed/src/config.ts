import { BROWSER_URL, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://www.indeed.com",
  myJobsOrigin: "https://myjobs.indeed.com",
  smartApplyOrigin: "https://smartapply.indeed.com",
  name: "Indeed",
} as const;

export const SERVER = { name: "indeed-mcp", version: "1.1.0" } as const;

export const PATHS = {
  home: "/",
  pay: "/onboarding/pay",
  search: "/jobs",
  job: "/viewjob",
  applications: "/applied",
  applied: "/applied",
  saved: "/saved",
  // /settings is a 404: the signed-in profile (resume + preferences) is served
  // from its own host, with the onboarding answers under /preferences.
  profile: "https://profile.indeed.com/",
  preferences: "https://profile.indeed.com/preferences",
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxDescriptionChars: 30_000,
  maxApplySteps: 12,
  stepTimeoutMs: 30_000,
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the INDEED_* variables exist only for tests and overrides.
export const BROWSER = {
  url: envPath("INDEED_BROWSER_URL", BROWSER_URL),
  tokenFile: envPath("INDEED_BROWSER_TOKEN_FILE", paths.browserToken),
} as const;

export const RECEIPT_DIR = envPath("INDEED_RECEIPT_DIR", receiptDir("indeed"));
export const TRACKER_FILE = envPath("INDEED_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("INDEED_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("INDEED_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("INDEED_CV_FILE_FR", paths.cvFrench);
export const WORK_DIR = paths.data;
