import fs from "node:fs";
import { formatHours } from "./dates.js";

/**
 * @typedef {Object} DoctorCheck
 * @property {string} name
 * @property {"ok" | "warn" | "fail"} status
 * @property {string} detail
 * @property {string} [path]
 */

/**
 * Check that a local file or directory exists and is fresh.
 *
 * @param {{name: string, path: string, required?: boolean, maxAgeDays?: number, kind?: "file" | "dir"}} args
 * @returns {DoctorCheck}
 */
export function fileCheck(args) {
  const check = { name: args.name, status: /** @type {const} */ ("ok"), detail: "", path: args.path };
  if (!args.path || !fs.existsSync(args.path)) {
    check.status = args.required === false ? "warn" : "fail";
    check.detail = "Missing.";
    return check;
  }
  const stat = fs.statSync(args.path);
  if (args.kind === "dir" && !stat.isDirectory()) {
    check.status = "fail";
    check.detail = "Not a directory.";
    return check;
  }
  if (args.kind !== "dir" && !stat.isFile()) {
    check.status = "fail";
    check.detail = "Not a file.";
    return check;
  }
  const ageDays = (Date.now() - stat.mtimeMs) / 86_400_000;
  if (args.maxAgeDays !== undefined && ageDays > args.maxAgeDays) {
    check.status = "warn";
    check.detail = `Stale: ${formatHours(ageDays * 24)} old (limit ${args.maxAgeDays} d).`;
    return check;
  }
  check.detail = stat.isDirectory()
    ? `Present (${fs.readdirSync(args.path).length} entries).`
    : `Present (${stat.size} bytes).`;
  return check;
}

/**
 * Check the local browser controller without revealing its token.
 *
 * @param {{url: string}} args
 * @returns {Promise<DoctorCheck>}
 */
export async function browserCheck(args) {
  const check = { name: "browser controller", status: /** @type {const} */ ("ok"), detail: "", path: args.url };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${args.url}/health`, { signal: controller.signal });
    if (!response.ok) {
      check.status = "fail";
      check.detail = `HTTP ${response.status}.`;
      return check;
    }
    const data = await response.json();
    check.detail = `Running (${data.browser ?? "browser"}) at ${data.url ?? "unknown page"}.`;
    if (/just a moment|verify you are human/i.test(String(data.title ?? ""))) {
      check.status = "warn";
      check.detail += " Challenge page is open; solve it in the controlled window.";
    }
    return check;
  } catch {
    check.status = "fail";
    check.detail = "Not reachable. Start the controller with `npm run browser` in the job-hunt workspace.";
    return check;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Aggregate checks into a stable report.
 *
 * @param {DoctorCheck[]} checks
 * @returns {{ok: boolean, failed: string[], warnings: string[], checks: DoctorCheck[]}}
 */
export function summarizeChecks(checks) {
  return {
    ok: checks.every((check) => check.status !== "fail"),
    failed: checks.filter((check) => check.status === "fail").map((check) => check.name),
    warnings: checks.filter((check) => check.status === "warn").map((check) => check.name),
    checks
  };
}
