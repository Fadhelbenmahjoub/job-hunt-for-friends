import { BROWSER_URL, cookieFile, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://www.bayt.com",
  name: "Bayt.com",
} as const;

export const SERVER = { name: "bayt-mcp", version: "1.2.0" } as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxDescriptionChars: 30_000,
  maxCvTextChars: 20_000,
} as const;

export const PATHS = {
  workspace: "/en/myworkspace-j/",
  cv: "/en/mycvs/",
  applications: "/en/myworkspace-j/job-applications/view-applications/",
  editForm: "/ajax/profile/profile/get-edit-mode-forms/?lang=en",
  search: "/en/jobs/",
  apply: "/en/job/apply/index",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the BAYT_* variables exist only for tests and overrides.
export const BROWSER = {
  url: envPath("BAYT_BROWSER_URL", BROWSER_URL),
  tokenFile: envPath("BAYT_BROWSER_TOKEN_FILE", paths.browserToken),
} as const;

export const COOKIE_FILE = envPath("BAYT_COOKIE_FILE", cookieFile("bayt"));
export const RECEIPT_DIR = envPath("BAYT_RECEIPT_DIR", receiptDir("bayt"));
export const TRACKER_FILE = envPath("BAYT_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("BAYT_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("BAYT_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("BAYT_CV_FILE_FR", paths.cvFrench);
