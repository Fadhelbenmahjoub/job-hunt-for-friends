import fs from "node:fs";
import path from "node:path";
import {
  BROWSER_URL,
  browserCheck,
  fileCheck,
  paths,
  sessionReport,
  summarizeChecks,
  type DoctorCheck,
} from "job-application-core";
import { AppError } from "../util/errors.js";
import { FILES, LIMITS, WORKSPACE_DIR } from "../config.js";

export interface RegistryServer {
  key: string;
  dir: string;
  site: string | null;
  auth: "none" | "cookies" | "browser";
  portal?: string;
  requiredCookies?: string[];
  writes: boolean;
  timeout: number;
  purpose: string;
}

export function loadRegistry(): RegistryServer[] {
  if (!fs.existsSync(FILES.registry)) {
    throw new AppError("NOT_FOUND", `Server registry not found: ${FILES.registry}`);
  }
  const parsed = JSON.parse(fs.readFileSync(FILES.registry, "utf8")) as { servers?: RegistryServer[] };
  if (!Array.isArray(parsed.servers)) {
    throw new AppError("PARSE_FAILED", `servers.json has no "servers" array: ${FILES.registry}`);
  }
  return parsed.servers;
}

function serverChecks(server: RegistryServer): DoctorCheck[] {
  const checks: DoctorCheck[] = [];
  const entry = path.join(WORKSPACE_DIR, server.dir, "dist", "index.js");
  const built = fileCheck({ name: `${server.key}: build`, path: entry });
  if (built.status === "fail") built.detail = "Not built. Run `npm run build` in the workspace root.";
  checks.push(built);

  if (server.auth === "cookies" && server.portal) {
    const file = path.join(FILES.sessionsRoot, `${server.portal}-cookies.json`);
    const report = sessionReport({
      file,
      portal: server.key,
      required: server.requiredCookies ?? [],
      maxAgeHours: LIMITS.cookieMaxAgeHours,
    });
    // Cookie values never leave this function: only names and ages are reported.
    checks.push({
      name: `${server.key}: session cookies`,
      status: !report.exists || report.required_missing.length > 0 ? "fail" : report.warnings.length > 0 ? "warn" : "ok",
      detail: !report.exists
        ? "Cookie file missing."
        : report.required_missing.length > 0
          ? `Missing cookies: ${report.required_missing.join(", ")}. ${report.remediation}`
          : report.warnings.length > 0
            ? `${report.warnings.join(" ")} Run \`npm run check:auth\` to confirm the login.`
            : `Present (${report.cookie_count} cookies, ${Math.round(report.age_hours ?? 0)} h old).`,
      path: file,
    });
  }
  // A read-only server writes no receipts, so a missing folder there is not a warning.
  if (server.portal && server.writes) {
    checks.push(
      fileCheck({
        name: `${server.key}: receipts folder`,
        path: path.join(FILES.receiptsRoot, server.portal),
        kind: "dir",
        required: false,
      }),
    );
  }
  return checks;
}

/** One report for the whole workspace: data files, CVs, sessions, builds and the browser. */
export async function runDoctor(args: { checkBrowser?: boolean } = {}): Promise<
  ReturnType<typeof summarizeChecks> & { workspace: string; data: string; servers: number }
> {
  const registry = loadRegistry();
  const checks: DoctorCheck[] = [
    fileCheck({ name: "tracker", path: FILES.tracker }),
    fileCheck({ name: "applicant profile", path: FILES.profile }),
    fileCheck({ name: "document catalog", path: FILES.documentCatalog, required: false }),
    fileCheck({ name: "credentials vault", path: FILES.vault, required: false }),
    fileCheck({ name: "CV (English)", path: paths.cvEnglish, maxAgeDays: LIMITS.cvMaxAgeDays }),
    fileCheck({ name: "CV (French)", path: paths.cvFrench, maxAgeDays: LIMITS.cvMaxAgeDays }),
    fileCheck({ name: "CV (compact, email)", path: paths.cvCompact, required: false }),
    fileCheck({ name: "browser token", path: FILES.browserToken, required: false }),
  ];
  for (const server of registry) checks.push(...serverChecks(server));

  if (args.checkBrowser !== false) {
    const browser = await browserCheck({ url: BROWSER_URL });
    const needed = registry.filter((server) => server.auth === "browser").map((server) => server.key);
    if (browser.status === "fail") {
      // The controller is only needed by the browser-driven portals.
      browser.status = "warn";
      browser.detail = `Not running. Needed by: ${needed.join(", ")}. Start it with \`npm run browser\` in ${WORKSPACE_DIR}.`;
    }
    checks.push(browser);
  }
  return { ...summarizeChecks(checks), workspace: WORKSPACE_DIR, data: FILES.receiptsRoot.replace(/[\\/]receipts$/, ""), servers: registry.length };
}
