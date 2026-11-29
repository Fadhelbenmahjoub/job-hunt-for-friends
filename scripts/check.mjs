#!/usr/bin/env node
// Build, typecheck and test every server listed in servers.json.
//
//   npm run check            offline: build + typecheck + unit tests
//   npm run check:live       also run the read-only smoke tests against the live sites
//   npm run check -- keejob  only the named server(s)
//
// Smoke tests never submit applications. Browser-driven servers are skipped in
// live mode when the browser controller is not running.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "servers.json"), "utf8")).servers;
const argv = process.argv.slice(2);
const live = argv.includes("--live");
const only = argv.filter((arg) => !arg.startsWith("--"));

async function browserUp() {
  try {
    const response = await fetch(process.env.JOB_HUNT_BROWSER_URL || "http://127.0.0.1:7788/health", {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function run(cwd, command, args) {
  const started = Date.now();
  // One command string: npm is a .cmd shim on Windows and needs the shell.
  const result = spawnSync([command, ...args].join(" "), { cwd, encoding: "utf8", shell: true });
  return {
    ok: result.status === 0,
    seconds: ((Date.now() - started) / 1000).toFixed(1),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
  };
}

const hasBrowser = live ? await browserUp() : false;
const rows = [];
let failed = false;

// The shared core library has its own tests: the form driver is used by several
// servers, so it is checked once, before the per-server loop.
if (only.length === 0 || only.includes("core")) {
  const started = Date.now();
  const result = run(root, "node", ["--test", "packages/core/test/form.test.mjs"]);
  rows.push({ server: "core", build: "n/a", typecheck: "n/a", unit: result.ok ? `ok ${((Date.now() - started) / 1000).toFixed(1)}s` : "FAILED" });
  if (!result.ok) {
    failed = true;
    console.error(`\n--- core: unit failed ---\n${result.output.split("\n").slice(-25).join("\n")}\n`);
  }
}

// Skills are part of the workspace contract: a malformed one must fail the build
// just like a broken server.
if (only.length === 0 || only.includes("skills")) {
  const result = run(root, "node", ["scripts/check-skills.mjs"]);
  rows.push({ server: "skills", build: "n/a", typecheck: "n/a", unit: result.ok ? "ok" : "FAILED" });
  if (!result.ok) {
    failed = true;
    console.error(`\n--- skills: invalid ---\n${result.output.split("\n").slice(-20).join("\n")}\n`);
  }
}

for (const server of registry) {
  if (only.length > 0 && !only.includes(server.key) && !only.includes(path.basename(server.dir))) continue;
  const cwd = path.join(root, server.dir);
  const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  const steps = [
    ["build", ["run", "build"]],
    ["typecheck", ["run", "typecheck"]],
    ["unit", pkg.scripts.unit ? ["run", "unit"] : ["run", "test:unit"]],
  ];
  if (live) steps.push(["smoke", ["run", "smoke"]]);

  const row = { server: server.key };
  for (const [name, args] of steps) {
    if (name === "smoke" && server.auth === "browser" && !hasBrowser) {
      row[name] = "skipped (browser controller not running)";
      continue;
    }
    const result = run(cwd, "npm", args);
    row[name] = result.ok ? `ok ${result.seconds}s` : "FAILED";
    if (!result.ok) {
      failed = true;
      console.error(`\n--- ${server.key}: ${name} failed ---\n${result.output.split("\n").slice(-25).join("\n")}\n`);
      break;
    }
  }
  rows.push(row);
}

console.table(rows);
if (failed) {
  console.error("Some checks failed.");
  process.exit(1);
}
console.log(live ? "All checks passed (including live smoke tests)." : "All offline checks passed. Run `npm run check:live` for the live smoke tests.");
