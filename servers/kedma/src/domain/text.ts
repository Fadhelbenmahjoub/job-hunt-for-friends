import { SITE } from "../config.js";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
  laquo: "«",
  raquo: "»",
  middot: "·",
  bull: "•",
  deg: "°",
  euro: "€",
  times: "×",
  divide: "÷",
  eacute: "é",
  egrave: "è",
  agrave: "à",
  ccedil: "ç",
  ugrave: "ù",
  ecirc: "ê",
  ocirc: "ô",
  icirc: "î",
  acirc: "â",
  euml: "ë",
  iuml: "ï",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
};

export function decodeEntities(input: string): string {
  if (!input) {
    return "";
  }
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, code: string) => {
    if (code.startsWith("#")) {
      const isHex = code[1] === "x" || code[1] === "X";
      const digits = isHex ? code.slice(2) : code.slice(1);
      const value = Number.parseInt(digits, isHex ? 16 : 10);
      if (Number.isFinite(value) && value > 0 && value <= 0x10ffff) {
        try {
          return String.fromCodePoint(value);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

export function collapseWhitespace(input: string): string {
  return input.replace(/[\s\u00a0\u200b\u200c\u200d\ufeff]+/g, " ").trim();
}

export function stripHtml(input: string): string {
  if (!input) {
    return "";
  }
  return collapseWhitespace(decodeEntities(input.replace(/<[^>]*>/g, " ")));
}

export function truncate(input: string, maxChars: number): string {
  if (input.length <= maxChars) {
    return input;
  }
  const slice = input.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > maxChars * 0.7 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`;
}

export function htmlToText(input: string): string {
  if (!input) {
    return "";
  }
  let html = input;

  const footerIndex = html.indexOf("blogger-post-footer");
  if (footerIndex > -1) {
    const start = html.lastIndexOf("<div", footerIndex);
    if (start > -1) {
      html = html.slice(0, start);
    }
  }

  html = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|table|ul|ol|header|footer)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " | ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<img\b[^>]*\balt\s*=\s*["']([^"']+)["'][^>]*>/gi, " $1 ")
    .replace(/<[^>]+>/g, " ");

  html = decodeEntities(html).replace(/\r/g, "");

  return html
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, " ").replace(/\s*\|\s*$/g, "").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function toAbsoluteUrl(href: string, base: string = SITE.origin): string | null {
  const raw = decodeEntities((href ?? "").trim());
  if (!raw || raw.startsWith("#") || /^(javascript|data|mailto|tel):/i.test(raw)) {
    return null;
  }
  try {
    return new URL(raw, base).toString();
  } catch {
    return null;
  }
}

export interface Anchor {
  url: string;
  label: string;
}

export function extractAnchors(html: string): Anchor[] {
  const anchors: Anchor[] = [];
  const regex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const attributes = match[1] ?? "";
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(attributes);
    const href = hrefMatch?.[1];
    if (!href) {
      continue;
    }
    const url = toAbsoluteUrl(href);
    if (!url) {
      continue;
    }
    const label = stripHtml(match[2] ?? "");
    anchors.push({ url, label });
  }
  return anchors;
}

export function extractImages(html: string): string[] {
  const urls: string[] = [];
  const regex = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const url = toAbsoluteUrl(match[1] ?? "");
    if (url) {
      urls.push(url);
    }
  }
  return [...new Set(urls)];
}

export function upscaleBloggerImage(url: string, size = 320): string {
  if (!url) {
    return url;
  }
  let output = url;
  if (/googleusercontent\.com/.test(url)) {
    output = output.replace(/\/s\d+(?:-c)?\//, `/s${size}/`);
    output = output.replace(/\/w\d+-h\d+(?:-[^/]+)?\//, `/w${size}-h${size}-p-k-no-nu/`);
    output = output.replace(/\/s\d+-rw\//, `/s${size}-rw/`);
  }
  return output;
}

export function normalizeForMatch(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىي]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
    .toLowerCase()
    .replace(/[’'`´]/g, "")
    .replace(/[\u060c,;،؛]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function containsNormalized(haystack: string, needle: string): boolean {
  const normalizedNeedle = normalizeForMatch(needle);
  if (!normalizedNeedle) {
    return true;
  }
  return normalizeForMatch(haystack).includes(normalizedNeedle);
}

export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const output: T[] = [];
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    output.push(item);
  }
  return output;
}
