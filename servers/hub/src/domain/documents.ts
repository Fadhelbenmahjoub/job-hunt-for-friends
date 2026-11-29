import fs from "node:fs";
import path from "node:path";
import { hashFile } from "job-application-core";
import { CV_DIR, DATA_DIR, DOCUMENTS_DIR, FILES } from "../config.js";

export const DOCUMENT_KINDS = [
  "identity",
  "diploma",
  "transcript",
  "recognition",
  "certificate",
  "language",
  "cv",
  "photo",
  "study-abroad",
  "other",
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface DocumentEntry {
  kind: DocumentKind;
  description: string;
  path: string;
  file: string;
  extension: string;
  size_bytes: number;
  modified: string;
  catalogued: boolean;
  sha256?: string | null;
}

interface CatalogEntry {
  kind?: DocumentKind;
  description?: string;
}

/** Filename heuristics, used only for files the catalog does not describe yet. */
const RULES: Array<{ test: RegExp; kind: DocumentKind; description: string }> = [
  { test: /\bcin\b|cin[ _]/i, kind: "identity", description: "National ID card (CIN)" },
  { test: /passport|passeport/i, kind: "identity", description: "Passport" },
  { test: /bac\b/i, kind: "diploma", description: "Baccalaureate certificate" },
  { test: /relev|notes/i, kind: "transcript", description: "Transcript" },
  { test: /dipl[oô]me/i, kind: "diploma", description: "Diploma" },
  { test: /equivalence|équivalence/i, kind: "recognition", description: "Equivalence decision" },
  { test: /comparability|verification/i, kind: "recognition", description: "CIMEA certificate" },
  { test: /attestation/i, kind: "certificate", description: "Attestation" },
  { test: /toeic|ielts|toefl|delf|tcf/i, kind: "language", description: "Language test certificate" },
  { test: /acceptance|domanda|devis|admission/i, kind: "study-abroad", description: "Study-abroad application document" },
  { test: /\bcv\b|resume|full-stack|ingenieur logiciel/i, kind: "cv", description: "CV" },
  { test: /photo/i, kind: "photo", description: "Profile photo" },
];

const DOCUMENT_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".docx", ".doc"]);

function loadCatalog(): Record<string, CatalogEntry> {
  if (!fs.existsSync(FILES.documentCatalog)) return {};
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(FILES.documentCatalog, "utf8"));
    const documents = (parsed as { documents?: Record<string, CatalogEntry> }).documents;
    return documents && typeof documents === "object" ? documents : {};
  } catch {
    return {};
  }
}

function walk(dir: string, depth: number): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    // Cloud-synced files (OneDrive) are reparse points: Dirent.isFile() is false
    // for them, so always ask stat, which follows the link.
    let stat: fs.Stats;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      if (depth > 0 && !entry.name.startsWith(".")) files.push(...walk(full, depth - 1));
    } else if (stat.isFile() && DOCUMENT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files;
}

export function classify(fileName: string): { kind: DocumentKind; description: string } {
  for (const rule of RULES) {
    if (rule.test.test(fileName)) return { kind: rule.kind, description: rule.description };
  }
  return { kind: "other", description: "Uncatalogued document" };
}

function catalogKey(file: string): string {
  return path.basename(file).normalize("NFC").toLowerCase();
}

/** Every uploadable document the candidate owns, with absolute paths for upload tools. */
export function listDocuments(args: { kind?: DocumentKind; query?: string; withHash?: boolean } = {}): DocumentEntry[] {
  const catalog = Object.fromEntries(
    Object.entries(loadCatalog()).map(([name, entry]) => [name.normalize("NFC").toLowerCase(), entry]),
  );
  const candidates = [
    ...walk(DOCUMENTS_DIR, 2),
    ...walk(CV_DIR, 0).filter((file) => file.toLowerCase().endsWith(".pdf")),
    ...walk(path.join(DATA_DIR, "cv"), 0),
    ...(fs.existsSync(FILES.photo) ? [FILES.photo] : []),
  ];
  const cvFolders = [CV_DIR, path.join(DATA_DIR, "cv")].map((dir) => path.resolve(dir).toLowerCase());
  const needle = args.query?.trim().toLowerCase();
  const entries: DocumentEntry[] = [];
  for (const file of candidates) {
    const stat = fs.statSync(file);
    const known = catalog[catalogKey(file)];
    const inCvFolder = cvFolders.includes(path.dirname(path.resolve(file)).toLowerCase());
    const guess = inCvFolder ? { kind: "cv" as const, description: "CV" } : classify(path.basename(file));
    const entry: DocumentEntry = {
      kind: known?.kind ?? guess.kind,
      description: known?.description ?? guess.description,
      path: file,
      file: path.basename(file),
      extension: path.extname(file).toLowerCase().slice(1),
      size_bytes: stat.size,
      modified: stat.mtime.toISOString(),
      catalogued: Boolean(known),
    };
    if (args.kind && entry.kind !== args.kind) continue;
    if (needle && !`${entry.file} ${entry.description} ${entry.kind}`.toLowerCase().includes(needle)) continue;
    if (args.withHash) entry.sha256 = hashFile(file);
    entries.push(entry);
  }
  return entries.sort((left, right) => left.kind.localeCompare(right.kind) || left.file.localeCompare(right.file));
}
