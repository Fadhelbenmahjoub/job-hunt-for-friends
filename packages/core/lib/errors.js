/**
 * Typed application errors shared by every job-application MCP.
 * Codes are a superset of the ones used by individual servers so a single
 * implementation can be re-exported from each `src/util/errors.ts`.
 */

export const ERROR_CODES = Object.freeze({
  INVALID_INPUT: "INVALID_INPUT",
  NOT_FOUND: "NOT_FOUND",
  UPSTREAM_UNAVAILABLE: "UPSTREAM_UNAVAILABLE",
  PARSE_FAILED: "PARSE_FAILED",
  RATE_LIMITED: "RATE_LIMITED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  JOB_EXPIRED: "JOB_EXPIRED",
  JOB_CLOSED: "JOB_CLOSED",
  ALREADY_APPLIED: "ALREADY_APPLIED",
  APPLICATION_REJECTED: "APPLICATION_REJECTED",
  FORM_REJECTED: "FORM_REJECTED",
  MISSING_ANSWERS: "MISSING_ANSWERS",
  NEEDS_ONBOARDING: "NEEDS_ONBOARDING",
  EXTERNAL_APPLICATION: "EXTERNAL_APPLICATION",
  RECEIPT_ERROR: "RECEIPT_ERROR",
  TRACKER_ERROR: "TRACKER_ERROR",
  UNSUPPORTED: "UNSUPPORTED"
});

export class AppError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {unknown} [details]
   */
  constructor(code, message, details) {
    super(message);
    this.name = "AppError";
    this.code = code;
    /** @type {unknown} */
    this.details = details;
  }
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAppError(error) {
  return error instanceof AppError;
}

/**
 * Convert any thrown value into the stable JSON error envelope used by the
 * MCP tools. Internal stack traces never leave the process.
 *
 * @param {unknown} error
 * @returns {{ok: false, error: {code: string, message: string, details?: unknown}}}
 */
export function toErrorPayload(error) {
  if (error instanceof AppError) {
    /** @type {{ok: false, error: {code: string, message: string, details?: unknown}}} */
    const payload = { ok: false, error: { code: error.code, message: error.message } };
    if (error.details !== undefined && error.details !== null) {
      payload.error.details = error.details;
    }
    return payload;
  }
  if (error instanceof Error) {
    return {
      ok: false,
      error: {
        code: "UPSTREAM_UNAVAILABLE",
        message: error.message || "Unknown error"
      }
    };
  }
  return {
    ok: false,
    error: { code: "UPSTREAM_UNAVAILABLE", message: "Unknown error" }
  };
}

/**
 * Human remediation text for common session failures.
 *
 * @param {string} portal
 * @param {string} [cookieFile]
 * @returns {string}
 */
export function sessionRemediation(portal, cookieFile) {
  const where = cookieFile ? ` (${cookieFile})` : "";
  return (
    `The ${portal} session is no longer authenticated. Sign in to ${portal} in the controlled Chrome window, ` +
    `then re-export the session cookies to${where || " the configured cookie file"}. ` +
    "Run the server's doctor command to confirm the fix."
  );
}
