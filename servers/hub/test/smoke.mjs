// Smoke test over stdio against the real data folder. Read-only: it never
// calls record_application.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text content");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
  cwd: process.cwd(),
  stderr: "pipe",
});
const client = new Client({ name: "hub-smoke", version: "1.0.0" });
await client.connect(transport);

const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
for (const expected of [
  "application_stats",
  "doctor",
  "find_application",
  "get_profile",
  "get_tracker",
  "get_workspace_info",
  "list_applications",
  "list_documents",
  "record_application",
  "upcoming_deadlines",
  "get_cover_letter_context",
  "save_cover_letter",
  "external_apply",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}
const call = async (name, args = {}) => payload(await client.callTool({ name, arguments: args }));

const info = await call("get_workspace_info");
assert.equal(info.ok, true);
assert.ok(info.servers.length >= 9);

const doctor = await call("doctor", { check_browser: false });
assert.ok(Array.isArray(doctor.checks));
assert.ok(!JSON.stringify(doctor).match(/"value"/), "doctor must not expose cookie values");

const profile = await call("get_profile", { field: "email" });
assert.equal(profile.ok, true);
assert.ok(profile.sections.length > 0);
const hidden = await call("get_profile", { field: "cin" });
assert.ok(hidden.sections.every((section) => section.fields.every((field) => !field.sensitive || field.value.startsWith("[hidden"))));

const documents = await call("list_documents");
assert.ok(documents.total > 10);
assert.ok(documents.documents.some((document) => document.kind === "cv"));

const applications = await call("list_applications", { limit: 5 });
assert.ok(applications.total > 0);
const stats = await call("application_stats");
assert.equal(stats.total, applications.total);

const found = await call("find_application", { company: "Vneuron" });
assert.equal(found.ok, true);

const deadlines = await call("upcoming_deadlines", { include_closed: true });
assert.ok(deadlines.total > 0);

const resources = (await client.listResources()).resources.map((resource) => resource.uri).sort();
assert.deepEqual(resources, ["profile://candidate", "receipts://latest", "tracker://applications"]);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      servers: info.servers.length,
      doctor_ok: doctor.ok,
      doctor_failed: doctor.failed,
      doctor_warnings: doctor.warnings,
      documents: documents.total,
      uncatalogued: documents.uncatalogued,
      applications: stats.total,
      by_portal: stats.by_portal,
      open_deadlines: deadlines.deadlines.filter((deadline) => deadline.status !== "closed").length,
    },
    null,
    2,
  ),
);
await client.close();
