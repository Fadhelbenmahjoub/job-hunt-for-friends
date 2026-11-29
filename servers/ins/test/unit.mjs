import assert from "node:assert/strict";

// Offline checks only: verify the built module loads and exports the expected functions.
const mod = await import("../dist/client/ins.js");
assert.equal(typeof mod.listPlans, "function");
assert.equal(typeof mod.getPlan, "function");

console.log("unit tests passed");