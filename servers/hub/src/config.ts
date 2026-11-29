import path from "node:path";
import { CV_HOME, envPath, paths } from "job-application-core";

export const SERVER = { name: "job-hunt-hub-mcp", version: "1.0.0" } as const;

// Every location comes from the shared core. The HUB_* variables exist only so
// tests can point the hub at a throwaway folder.
export const DATA_DIR = envPath("HUB_DATA_DIR", paths.data);
export const WORKSPACE_DIR = envPath("HUB_WORKSPACE_DIR", paths.workspace);
export const DOCUMENTS_DIR = envPath("HUB_DOCUMENTS_DIR", paths.documents);
export const CV_DIR = envPath("HUB_CV_DIR", CV_HOME);

export const FILES = {
  tracker: path.join(DATA_DIR, "tracker.md"),
  profile: path.join(DATA_DIR, "profile", "applicant-profile.md"),
  personalInfo: path.join(DATA_DIR, "profile", "PERSONAL_INFO_AND_DOCS.md"),
  documentCatalog: path.join(DATA_DIR, "profile", "documents.json"),
  vault: path.join(DATA_DIR, "vault", "credentials.dat"),
  receiptsRoot: path.join(DATA_DIR, "receipts"),
  sessionsRoot: path.join(DATA_DIR, "sessions"),
  registry: path.join(WORKSPACE_DIR, "servers.json"),
  browserToken: path.join(WORKSPACE_DIR, "tools", "browser", ".token"),
  photo: path.join(path.dirname(CV_DIR), "assets", "profile-photo.JPG"),
} as const;

export const LIMITS = {
  defaultPageSize: 50,
  maxPageSize: 500,
  maxTrackerChars: 60_000,
  cookieMaxAgeHours: 24 * 14,
  cvMaxAgeDays: 120,
} as const;

/** Channels for applications made outside a portal server. */
export const MANUAL_CHANNELS = ["email", "direct", "public-sector"] as const;
export type ManualChannel = (typeof MANUAL_CHANNELS)[number];

export const CHANNEL_LABEL: Record<ManualChannel, string> = {
  email: "Email",
  direct: "Direct",
  "public-sector": "Public sector",
};
