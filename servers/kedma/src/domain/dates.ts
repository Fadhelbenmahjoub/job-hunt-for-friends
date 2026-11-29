const DAY_MS = 24 * 60 * 60 * 1000;
const TUNIS_OFFSET_MINUTES = 60;

export function parseDate(input: string | null | undefined): Date | null {
  if (!input) {
    return null;
  }
  const value = new Date(input);
  if (Number.isNaN(value.getTime())) {
    return null;
  }
  return value;
}

export function toTunisIso(date: Date): string {
  const local = new Date(date.getTime() + TUNIS_OFFSET_MINUTES * 60_000);
  return local.toISOString().replace(/\.\d{3}Z$/, "+01:00");
}

export type DeadlineStatus = "open" | "closing_soon" | "closed" | "unknown";

export interface StatusInfo {
  status: DeadlineStatus;
  daysRemaining: number | null;
  hoursRemaining: number | null;
}

export function computeStatus(deadlineIso: string | null | undefined, now: Date = new Date()): StatusInfo {
  const deadline = parseDate(deadlineIso);
  if (!deadline) {
    return { status: "unknown", daysRemaining: null, hoursRemaining: null };
  }
  const remainingMs = deadline.getTime() - now.getTime();
  const daysRemaining =
    remainingMs >= 0 ? Math.ceil(remainingMs / DAY_MS) : Math.floor(remainingMs / DAY_MS);
  const hoursRemaining = Math.round(remainingMs / (60 * 60 * 1000));

  if (remainingMs <= 0) {
    return { status: "closed", daysRemaining, hoursRemaining };
  }
  if (remainingMs <= 7 * DAY_MS) {
    return { status: "closing_soon", daysRemaining, hoursRemaining };
  }
  return { status: "open", daysRemaining, hoursRemaining };
}

export function isWithinDays(iso: string, days: number, now: Date = new Date()): boolean {
  const date = parseDate(iso);
  if (!date) {
    return false;
  }
  return date.getTime() >= now.getTime() && date.getTime() <= now.getTime() + days * DAY_MS;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function normalizeTunisDateInput(
  value: string | undefined,
  mode: "start" | "end",
): string | undefined {
  if (!value) {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T${mode === "start" ? "00:00:00" : "23:59:59"}+01:00`;
  }
  if (/T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
    const withSeconds = value.length === 16 ? `${value}:00` : value;
    return `${withSeconds}+01:00`;
  }
  return value;
}

export function formatArabicDate(iso: string): string {
  const date = parseDate(iso);
  if (!date) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat("ar-TN", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Africa/Tunis",
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}
