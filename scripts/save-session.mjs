#!/usr/bin/env node
// Save the controlled browser's login for one cookie-based portal to its jar.
//
//   npm run session -- <portal>
//
// Sign in to the site in the controlled Chrome first. Cookie values go
// straight from the browser to sessions\<portal>-cookies.json; they are never
// printed. Only portals with "auth": "cookies" in servers.json are accepted.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cookieFile, createBrowserClient } from "job-application-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "servers.json"), "utf8")).servers;
const portal = process.argv[2];
const server = registry.find((item) => item.portal === portal && item.auth === "cookies");
if (!server) {
  const known = registry.filter((item) => item.auth === "cookies").map((item) => item.portal);
  console.error(`usage: npm run session -- <portal>\ncookie-based portals: ${known.join(", ")}`);
  process.exit(2);
}

const browser = createBrowserClient();
if (!(await browser.health()).ok) {
  console.error("The browser controller is not running. Start it with `npm run browser`, sign in to the site, then retry.");
  process.exit(1);
}
try {
  // Keep the current jar in memory: an export made while the browser is signed out
  // would otherwise replace a working jar with a partial one (seen 2026-11-26 with
  // tunisiejob, where sessionid was gone and only csrftoken was written). The
  // controller only writes to the canonical jar path, so back it up and restore it
  // when the required cookies are missing.
  const target = cookieFile(portal);
  const backup = fs.existsSync(target) ? fs.readFileSync(target) : null;
  const result = await browser.exportCookies(server.site, target, server.requiredCookies);
  const missing = (server.requiredCookies ?? []).filter((name) => !result.names.includes(name));
  if (missing.length > 0) {
    if (backup) fs.writeFileSync(target, backup);
    else {
      try {
        fs.unlinkSync(target);
      } catch {
        // nothing to clean up
      }
    }
    console.error(
      `Not saved: these login cookies are missing from the browser: ${missing.join(", ")}. ` +
        `Sign in to ${server.site} in the controlled browser and retry. The existing jar was left untouched.`,
    );
    process.exit(1);
  }
  console.log(`Saved ${result.count} cookies (${result.names.join(", ")}) to ${target}`);
  console.log(`Now run: npm run check:live -- ${server.key}`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    /Unknown route/.test(message)
      ? "The running browser controller is older than this command. Restart it (`npm run browser`), sign in again, then retry."
      : `Could not save the session: ${message}`,
  );
  process.exitCode = 1;
}
