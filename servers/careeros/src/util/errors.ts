/**
 * Error contract shared by every job-application MCP.
 * Implementation lives in the local `job-application-core` package so receipts,
 * tracker writes and tool envelopes stay consistent across servers.
 */
export { AppError, ERROR_CODES, isAppError, toErrorPayload } from "job-application-core";
export type { ErrorCode } from "job-application-core";
