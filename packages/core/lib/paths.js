// Single source of truth for every filesystem location the job-hunt servers use.
//
// Code lives in the workspace (JOB_HUNT_HOME), private data lives in the data
// home (JOB_HUNT_DATA). Servers must take their paths from here instead of
// hardcoding them, so moving either folder is a one-line change.
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Workspace root: the folder that holds servers/, packages/ and tools/. */
export const WORKSPACE_ROOT = process.env.JOB_HUNT_HOME || path.resolve(here, "..", "..", "..");

/** Private data home: receipts, sessions, vault, profile, tracker. Never in git. */
export const DATA_HOME =
  process.env.JOB_HUNT_DATA || path.join(os.homedir(), "Documents", "work applications");

/** Folder holding the current CV PDFs. */
export const CV_HOME =
  process.env.JOB_HUNT_CV_DIR || path.join(os.homedir(), "Documents", "Projects", "MY CV", "current");

/** Folder holding diplomas, ID scans and certificates. */
export const DOCUMENTS_HOME =
  process.env.JOB_HUNT_DOCUMENTS || path.join(os.homedir(), "Documents", "Education and Diplomas");

export const BROWSER_URL = process.env.JOB_HUNT_BROWSER_URL || "http://127.0.0.1:7788";

export const paths = Object.freeze({
  workspace: WORKSPACE_ROOT,
  data: DATA_HOME,
  documents: DOCUMENTS_HOME,
  tracker: path.join(DATA_HOME, "tracker.md"),
  profile: path.join(DATA_HOME, "profile", "applicant-profile.md"),
  personalInfo: path.join(DATA_HOME, "profile", "PERSONAL_INFO_AND_DOCS.md"),
  vault: path.join(DATA_HOME, "vault", "credentials.dat"),
  receiptsRoot: path.join(DATA_HOME, "receipts"),
  sessionsRoot: path.join(DATA_HOME, "sessions"),
  stateRoot: path.join(DATA_HOME, "state"),
  cvEnglish: path.join(CV_HOME, "CV - English.pdf"),
  cvFrench: path.join(CV_HOME, "CV - French.pdf"),
  cvCompact: path.join(DATA_HOME, "cv", "CV.pdf"),
  photo:
    process.env.JOB_HUNT_PHOTO ||
    path.join(os.homedir(), "Documents", "Projects", "MY CV", "assets", "profile-photo.JPG"),
  browserToken: path.join(WORKSPACE_ROOT, "tools", "browser", ".token"),
});

function portalSlug(portal) {
  const slug = String(portal || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    throw new Error(`Invalid portal slug: "${portal}" (use lowercase letters, digits and dashes)`);
  }
  return slug;
}

/** receipts/<portal>/ */
export function receiptDir(portal) {
  return path.join(paths.receiptsRoot, portalSlug(portal));
}

/** sessions/<portal>-cookies.json */
export function cookieFile(portal) {
  return path.join(paths.sessionsRoot, `${portalSlug(portal)}-cookies.json`);
}

/** state/<name> for small caches and indexes a server owns. */
export function stateFile(name) {
  return path.join(paths.stateRoot, path.basename(String(name)));
}

/** Use an environment override when set, otherwise the workspace default. */
export function envPath(variable, fallback) {
  const value = process.env[variable];
  return value && value.trim() ? value.trim() : fallback;
}
