import { toTunisIso, parseDate, formatArabicDate } from "./dates.js";

export interface DeadlineInfo {
  iso: string;
  label: string;
  source: "structured" | "title";
}

const ARABIC_MONTHS: Record<string, number> = {
  جانفي: 1,
  يناير: 1,
  فيفري: 2,
  فبراير: 2,
  مارس: 3,
  أفريل: 4,
  افريل: 4,
  أبريل: 4,
  ابريل: 4,
  ماي: 5,
  مايو: 5,
  جوان: 6,
  يونيو: 6,
  جويلية: 7,
  يوليو: 7,
  أوت: 8,
  اوت: 8,
  أغسطس: 8,
  اغسطس: 8,
  سبتمبر: 9,
  أكتوبر: 10,
  اكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12,
};

const FRENCH_MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  février: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  août: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  décembre: 12,
};

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

function buildDeadline(day: number, month: number, year: number, label: string): DeadlineInfo | null {
  if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2000 || year > 2100) {
    return null;
  }
  const iso = `${year}-${pad(month)}-${pad(day)}T23:59:59+01:00`;
  const parsed = parseDate(iso);
  if (!parsed) {
    return null;
  }
  return { iso, label, source: "title" };
}

export function extractDeadlineFromTitle(title: string): DeadlineInfo | null {
  if (!title) {
    return null;
  }

  const arabicPattern =
    /(?:آخر|أخر|اخر|أجل|اجل)\s*(?:أجل|اجل|إجل)?\s*(?:للتسجيل|للتّسجيل|للتقديم|للترشح|للترشّح|لإيداع|لايداع|نهائي)?\s*(?:يوم\s*)?[:：\-–]?\s*(\d{1,2})\s+([\u0600-\u06ff]{3,})\s+(\d{4})/u;
  const arabicMatch = arabicPattern.exec(title);
  if (arabicMatch) {
    const day = Number.parseInt(arabicMatch[1] ?? "", 10);
    const monthName = arabicMatch[2] ?? "";
    const year = Number.parseInt(arabicMatch[3] ?? "", 10);
    const month = ARABIC_MONTHS[monthName];
    if (month) {
      return buildDeadline(day, month, year, `${day} ${monthName} ${year}`);
    }
  }

  const frenchPattern =
    /(?:date\s+limite|cl[oô]ture|avant\s+le|dernier\s+d[ée]lai)\s*[:：\-–]?\s*(?:le\s+)?(\d{1,2})(?:er)?\s+([a-zéûôàçè]+)\s+(\d{4})/i;
  const frenchMatch = frenchPattern.exec(title);
  if (frenchMatch) {
    const day = Number.parseInt(frenchMatch[1] ?? "", 10);
    const monthName = (frenchMatch[2] ?? "").toLowerCase();
    const year = Number.parseInt(frenchMatch[3] ?? "", 10);
    const month = FRENCH_MONTHS[monthName];
    if (month) {
      return buildDeadline(day, month, year, `${day} ${monthName} ${year}`);
    }
  }

  return null;
}

export function normalizeDeadlineIso(raw: string): string | null {
  const value = raw.trim();
  if (!value) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T23:59:59+01:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
    return `${value.length === 16 ? `${value}:00` : value}+01:00`;
  }
  const parsed = parseDate(value);
  if (!parsed) {
    return null;
  }
  return toTunisIso(parsed);
}

export function extractDeadlineFromHtml(html: string): DeadlineInfo | null {
  if (!html) {
    return null;
  }
  const patterns = [
    /\bend-date\s*=\s*["']([^"']+)["']/i,
    /\bdata-end-date\s*=\s*["']([^"']+)["']/i,
    /\bend_date\s*=\s*["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    const raw = match?.[1];
    if (!raw) {
      continue;
    }
    const iso = normalizeDeadlineIso(raw);
    if (iso) {
      return { iso, label: formatArabicDate(iso), source: "structured" };
    }
  }
  return null;
}

export function extractPositions(title: string): number | null {
  if (!title) {
    return null;
  }
  const role =
    "(?:عون|أعوان|إطار|اطار|عملة|سائق|حارس|متصرف|مهندس|تقني|كاتب|أستاذ|استاذ|منشط|عامل|أطباء|اطباء|ممرض|فني|إداري|اداري)";
  const patterns = [
    new RegExp(
      `(?:انتداب|انتدابات|توظيف|recrute|recrutement)\\s*(?:عدد\\s*)?(\\d{1,4})\\s*(?=${role})`,
      "i",
    ),
    new RegExp(`(\\d{1,4})\\s*${role}`, "i"),
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(title);
    if (!match) {
      continue;
    }
    const value = Number.parseInt(match[1] ?? "", 10);
    if (!Number.isFinite(value) || value <= 0 || value > 5000) {
      continue;
    }
    if (value >= 1900 && value <= 2100) {
      continue;
    }
    return value;
  }
  return null;
}
