const DAY_MS = 24 * 60 * 60 * 1000;

/** Tunisia has used UTC+01:00 without DST since 2008. */
export const TUNIS_OFFSET = "+01:00";
export const TUNIS_TIME_ZONE = "Africa/Tunis";

/**
 * Parse a date-ish value into a Date. Date-only values are interpreted as the
 * end of that day in Africa/Tunis, which is what job deadlines mean in
 * practice.
 *
 * @param {string | number | Date | null | undefined} value
 * @param {"start" | "end"} [boundary]
 * @returns {Date | null}
 */
export function parseDate(value, boundary = "end") {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const time = boundary === "start" ? "00:00:00" : "23:59:59";
    const date = new Date(`${raw}T${time}${TUNIS_OFFSET}`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
    const normalized = raw.replace(" ", "T");
    const withSeconds = normalized.length === 16 ? `${normalized}:00` : normalized;
    const date = new Date(`${withSeconds}${TUNIS_OFFSET}`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Normalize structured or loose input to an ISO 8601 string with +01:00.
 *
 * @param {string | null | undefined} raw
 * @returns {string | null}
 */
export function toTunisIso(raw) {
  const date = parseDate(raw, "end");
  if (!date) return null;
  return formatTunisIso(date);
}

/**
 * @param {Date} date
 * @returns {string | null}
 */
export function formatTunisIso(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TUNIS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}${TUNIS_OFFSET}`;
}

/**
 * Deadline status used by the read-only boards.
 *
 * @param {string | Date | null | undefined} deadline
 * @param {Date} [now]
 * @returns {{status: "open" | "closing_soon" | "closed" | "unknown", days_remaining: number | null}}
 */
export function deadlineStatus(deadline, now = new Date()) {
  const target = deadline instanceof Date ? deadline : parseDate(deadline, "end");
  if (!target) return { status: "unknown", days_remaining: null };
  const delta = target.getTime() - now.getTime();
  const days = Math.ceil(delta / DAY_MS);
  if (delta < 0) return { status: "closed", days_remaining: days };
  if (delta <= 7 * DAY_MS) return { status: "closing_soon", days_remaining: days };
  return { status: "open", days_remaining: days };
}

/**
 * @param {string | Date | null | undefined} value
 * @param {string} [timeZone]
 * @returns {string | null}
 */
export function formatDateOnly(value, timeZone = "UTC") {
  const date = value instanceof Date ? value : parseDate(value, "end");
  if (!date) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

/**
 * @returns {string} ISO timestamp for receipts.
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * "2 hours ago" style age for doctor output.
 *
 * @param {number} hours
 * @returns {string}
 */
export function formatHours(hours) {
  if (!Number.isFinite(hours)) return "unknown";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} d`;
}
