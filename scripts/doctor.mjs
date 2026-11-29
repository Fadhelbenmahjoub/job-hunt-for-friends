#!/usr/bin/env node
// Human-readable health report for the whole workspace.
//
//   npm run doctor
//
// Uses the hub server's doctor, so the CLI and the MCP tool can never disagree.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const built = path.join(root, "servers", "hub", "dist", "domain", "health.js");
if (!fs.existsSync(built)) {
  console.error("The hub server is not built. Run `npm run build` first.");
  process.exit(1);
}
const { runDoctor } = await import(pathToFileURL(built).href);
const report = await runDoctor();

const mark = { ok: "ok  ", warn: "WARN", fail: "FAIL" };
console.log(`workspace: ${report.workspace}`);
console.log(`data:      ${report.data}\n`);
for (const check of report.checks) {
  console.log(`[${mark[check.status]}] ${check.name.padEnd(34)} ${check.detail}`);
}
console.log(
  `\n${report.ok ? "Healthy" : "Problems found"}: ${report.failed.length} failed, ${report.warnings.length} warnings, ${report.servers} servers.`,
);
process.exit(report.ok ? 0 : 1);
