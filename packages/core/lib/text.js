import fs from "node:fs";
import crypto from "node:crypto";

const NAMED_ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", "\""],
  ["apos", "'"],
  ["nbsp", " "],
  ["hellip", "…"],
  ["ndash", "–"],
  ["mdash", "—"],
  ["rsquo", "’"],
  ["lsquo", "‘"],
  ["rdquo", "”"],
  ["ldquo", "“"],
  ["euro", "€"],
  ["deg", "°"],
  ["middot", "·"],
  ["bull", "•"],
  ["times", "×"],
  ["copy", "©"],
  ["reg", "®"],
  ["laquo", "«"],
  ["raquo", "»"]
]);

/**
 * Decode named and numeric HTML entities without pulling in an HTML parser.
 *
 * @param {string} input
 * @returns {string}
 */
export function decodeEntities(input) {
  if (!input) return "";
  return input.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    const key = String(entity).toLowerCase();
    if (key.startsWith("#x")) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) ? safeCodePoint(code, match) : match;
    }
    if (key.startsWith("#")) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? safeCodePoint(code, match) : match;
    }
    return NAMED_ENTITIES.get(key) ?? match;
  });
}

function safeCodePoint(code, fallback) {
  if (code < 1 || code > 0x10ffff) return fallback;
  try {
    return String.fromCodePoint(code);
  } catch {
    return fallback;
  }
}

/**
 * Collapse all runs of whitespace (including NBSP) into single spaces.
 *
 * @param {string} input
 * @returns {string}
 */
export function collapseWhitespace(input) {
  return (input ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Remove script/style/noscript blocks and tags, preserving readable breaks.
 *
 * @param {string} html
 * @returns {string}
 */
export function htmlToText(html) {
  if (!html) return "";
  const withoutNoise = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const withBreaks = withoutNoise
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|blockquote)>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(withBreaks)
    .split("\n")
    .map((line) => collapseWhitespace(line))
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Strip tags and return a single clean line.
 *
 * @param {string} html
 * @returns {string}
 */
export function stripHtml(html) {
  if (!html) return "";
  return collapseWhitespace(decodeEntities(String(html).replace(/<[^>]+>/g, " ")));
}

/**
 * @param {string} input
 * @param {number} max
 * @returns {string}
 */
export function truncate(input, max) {
  const value = input ?? "";
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Resolve a possibly relative URL against a base, returning null on failure.
 *
 * @param {string | undefined | null} url
 * @param {string} [base]
 * @returns {string | null}
 */
export function absoluteUrl(url, base) {
  if (!url) return null;
  try {
    return new URL(url, base).toString();
  } catch {
    return null;
  }
}

const ARABIC_DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;

/**
 * Normalize text for matching only. Returned display text is never modified.
 *
 * @param {string} input
 * @returns {string}
 */
export function normalizeForSearch(input) {
  return (input ?? "")
    .toString()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(ARABIC_DIACRITICS, "")
    .replace(/\u0640/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Check whether `haystack` contains `needle` after normalization.
 *
 * @param {string} haystack
 * @param {string} needle
 * @returns {boolean}
 */
export function containsNormalized(haystack, needle) {
  const normalizedNeedle = normalizeForSearch(needle);
  if (!normalizedNeedle) return true;
  return normalizeForSearch(haystack).includes(normalizedNeedle);
}

/**
 * Safe path/segment component.
 *
 * @param {string} input
 * @param {number} [max]
 * @returns {string}
 */
export function safeFilePart(input, max = 80) {
  return (input ?? "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, max) || "unknown";
}

/**
 * SHA-256 of a file, or null when it does not exist.
 *
 * @param {string} filePath
 * @returns {string | null}
 */
export function hashFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

/**
 * @param {string} input
 * @returns {string}
 */
export function sha256(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Escape a value for a Markdown table cell.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function markdownCell(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}
