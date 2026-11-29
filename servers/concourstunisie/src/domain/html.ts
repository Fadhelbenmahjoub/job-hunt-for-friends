import he from "he";

export interface Anchor {
  url: string;
  label: string;
}

export function decodeEntities(input: string): string {
  return he.decode(input ?? "");
}

export function stripHtml(input: string): string {
  if (!input) return "";
  const text = input
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToText(input: string): string {
  return stripHtml(input);
}

export function toAbsoluteUrl(url: string, base: string): string {
  try {
    return new URL(url, base).toString();
  } catch {
    return url;
  }
}

export function extractAnchors(html: string, baseUrl: string): Anchor[] {
  const anchors: Anchor[] = [];
  const pattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = match[1]?.trim();
    if (!href || href.startsWith("#") || href.toLowerCase().startsWith("javascript:")) continue;
    const label = stripHtml(match[2] ?? "").replace(/\s+/g, " ").trim();
    anchors.push({ url: toAbsoluteUrl(href, baseUrl), label });
  }
  return anchors;
}

export function extractImages(html: string, baseUrl: string): string[] {
  const images: string[] = [];
  const pattern = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const src = match[1]?.trim();
    if (!src || src.startsWith("data:")) continue;
    images.push(toAbsoluteUrl(src, baseUrl));
  }
  return images;
}

export function truncate(input: string, maxChars: number): string {
  if (input.length <= maxChars) return input;
  const cut = input.slice(0, maxChars);
  const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "));
  return `${cut.slice(0, lastBreak > maxChars * 0.6 ? lastBreak : maxChars).trimEnd()}\n…`;
}

export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(item);
  }
  return result;
}

export function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
}

export function normalizeForSearch(input: string): string {
  return decodeEntities(input)
    .normalize("NFKD")
    // \p{M} drops every combining mark: Latin accents and, after NFKD, the
    // Arabic hamza/madda that turns أ إ آ into a bare alef. Listing ranges by
    // hand misses U+0654/U+0655, which is how "إعلامية" became "ا علاميه".
    .replace(/\p{M}/gu, "")
    // Then fold the letter shapes authors write inconsistently (ى ي, ة ه).
    .replace(/\u0649/g, "\u064a")
    .replace(/\u0629/g, "\u0647")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
