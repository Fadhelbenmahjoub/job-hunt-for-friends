import { normalizeArabicDigits } from "./html.js";

export type DeadlineStatus = "open" | "closing_soon" | "closed" | "unknown";
export type DeadlineSource = "title" | "excerpt" | "content";

export interface DeadlineInfo {
  iso: string;
  label: string;
  source: DeadlineSource;
  keyword: string;
  confidence: number;
}

export interface DeadlineStatusInfo {
  status: DeadlineStatus;
  daysRemaining: number | null;
}

const AR_MONTHS: Record<string, number> = {
  يناير: 1,
  جانفي: 1,
  فيفري: 2,
  فبراير: 2,
  مارس: 3,
  أفريل: 4,
  ابريل: 4,
  أبريل: 4,
  ماي: 5,
  مايو: 5,
  جوان: 6,
  يونيو: 6,
  جويلية: 7,
  يوليو: 7,
  أوت: 8,
  اوت: 8,
  أغسطس: 8,
  سبتمبر: 9,
  أكتوبر: 10,
  اكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12,
};

const FR_MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  // abbreviations used by tunisie-concours.tn
  janv: 1,
  fevr: 2,
  avr: 4,
  juil: 7,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const KEYWORD_PATTERN =
  /(آخر\s*أجل|أخر\s*أجل|آخر\s*اجل|أخر\s*اجل|آخر\s*آجال|أخر\s*آجال|آخر\s*الآجال|أخر\s*الآجال|آخر\s*موعد|أخر\s*موعد|غلق\s*باب\s*الترشح|غلق\s*الترشح|غلق\s*التسجيل|تاريخ\s*الغلق|ينتهي|date\s*limite|au\s*plus\s*tard|avant\s*le|cl[oô]ture|deadline)/gi;

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function cleanText(input: string): string {
  return normalizeArabicDigits(input)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

function makeIso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function inferYear(month: number, day: number, now: Date): number {
  const currentYear = now.getUTCFullYear();
  const candidate = new Date(Date.UTC(currentYear, month - 1, day));
  const diffDays = (candidate.getTime() - now.getTime()) / 86_400_000;
  return diffDays < -30 ? currentYear + 1 : currentYear;
}

function monthNumber(token: string): number | null {
  const cleaned = stripDiacritics(token).replace(/[.,:;]+$/g, "").trim();
  if (AR_MONTHS[cleaned]) return AR_MONTHS[cleaned];
  if (FR_MONTHS[cleaned]) return FR_MONTHS[cleaned];
  return null;
}

function parseDateInWindow(text: string, now: Date): { iso: string; label: string; explicitYear: boolean } | null {
  // YYYY-MM-DD / YYYY/MM/DD
  let match = /(\d{4})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{1,2})/.exec(text);
  if (match) {
    const iso = makeIso(Number(match[1]), Number(match[2]), Number(match[3]));
    if (iso) return { iso, label: match[0], explicitYear: true };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  match = /(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{2,4})/.exec(text);
  if (match) {
    const yearRaw = Number(match[3]);
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const iso = makeIso(year, Number(match[2]), Number(match[1]));
    if (iso) return { iso, label: match[0], explicitYear: true };
  }

  // DD month YYYY
  match = /(\d{1,2})\s+([A-Za-zÀ-ÿ\u0600-\u06FF]{3,})\s+(\d{4})/.exec(text);
  if (match) {
    const month = monthNumber(match[2]);
    if (month) {
      const iso = makeIso(Number(match[3]), month, Number(match[1]));
      if (iso) return { iso, label: match[0], explicitYear: true };
    }
  }

  // DD month (year inferred)
  match = /(\d{1,2})\s+([A-Za-zÀ-ÿ\u0600-\u06FF]{3,})/.exec(text);
  if (match) {
    const month = monthNumber(match[2]);
    if (month) {
      const year = inferYear(month, Number(match[1]), now);
      const iso = makeIso(year, month, Number(match[1]));
      if (iso) return { iso, label: match[0], explicitYear: false };
    }
  }

  return null;
}

export function extractDeadlineFromText(
  rawText: string,
  source: DeadlineSource,
  now = new Date(),
): DeadlineInfo | null {
  const text = cleanText(rawText);
  if (!text) return null;
  const candidates: DeadlineInfo[] = [];
  const baseConfidence = source === "title" ? 0.95 : source === "excerpt" ? 0.82 : 0.72;

  KEYWORD_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = KEYWORD_PATTERN.exec(text)) !== null) {
    const keyword = match[0];
    const start = Math.max(0, match.index - 40);
    const end = Math.min(text.length, match.index + keyword.length + 220);
    const window = text.slice(start, end);
    const parsed = parseDateInWindow(window, now);
    if (!parsed) continue;
    const confidence = Math.min(0.99, baseConfidence + (parsed.explicitYear ? 0.03 : 0));
    candidates.push({
      iso: parsed.iso,
      label: parsed.label,
      source,
      keyword,
      confidence,
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((left, right) => {
    if (right.confidence !== left.confidence) return right.confidence - left.confidence;
    return left.iso.localeCompare(right.iso);
  });
  return candidates[0] ?? null;
}

export function extractDeadline(input: {
  title?: string;
  excerpt?: string;
  content?: string;
  now?: Date;
}): DeadlineInfo | null {
  const now = input.now ?? new Date();
  const sources: Array<[DeadlineSource, string | undefined]> = [
    ["title", input.title],
    ["excerpt", input.excerpt],
    ["content", input.content],
  ];
  for (const [source, text] of sources) {
    if (!text) continue;
    const deadline = extractDeadlineFromText(text, source, now);
    if (deadline) return deadline;
  }
  return null;
}

export function computeStatus(iso: string | null | undefined, now = new Date()): DeadlineStatusInfo {
  if (!iso) return { status: "unknown", daysRemaining: null };
  const deadline = new Date(`${iso}T23:59:59Z`);
  if (Number.isNaN(deadline.getTime())) return { status: "unknown", daysRemaining: null };
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59));
  const daysRemaining = Math.ceil((deadline.getTime() - today.getTime()) / 86_400_000);
  if (daysRemaining < 0) return { status: "closed", daysRemaining };
  if (daysRemaining <= 7) return { status: "closing_soon", daysRemaining };
  return { status: "open", daysRemaining };
}

export function deadlineParts(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}
