// Run by unit.mjs in a child process, because the cookie file path is read when the module loads.
// Proves a running server picks up a login saved later by `npm run session`, without a restart.
import assert from "node:assert/strict";
import fs from "node:fs";

const file = process.env.TUNISIEJOB_COOKIE_FILE;
assert.ok(file, "TUNISIEJOB_COOKIE_FILE must be set by the parent test");
const { hasSession } = await import("../dist/client/http.js");

fs.writeFileSync(file, JSON.stringify([{ name: "csrftoken", value: "a" }]));
assert.equal(hasSession(), false, "no sessionid yet");

fs.writeFileSync(file, JSON.stringify([{ name: "csrftoken", value: "a" }, { name: "sessionid", value: "b" }]));
// Make the change visible even on filesystems with coarse timestamps.
const later = new Date(Date.now() + 5000);
fs.utimesSync(file, later, later);
assert.equal(hasSession(), true, "a login saved after start must be noticed");
console.log("jar refresh ok");
