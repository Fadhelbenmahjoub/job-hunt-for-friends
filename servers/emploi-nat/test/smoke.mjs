import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
  cwd: process.cwd(),
  stderr: "pipe",
});
const client = new Client({ name: "emploi-nat-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((tool) => tool.name).sort();
for (const expected of ["get_profile", "get_site_info", "update_profile"]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true, `get_site_info failed: ${JSON.stringify(site)}`);
assert.equal(site.logged_in, true);
assert.match(String(site.profile.email), /@/);

const profile = payload(await client.callTool({ name: "get_profile", arguments: {} }));
assert.equal(profile.ok, true);
assert.ok(profile.personal.adresse, "the profile should have an address");
assert.ok(Array.isArray(profile.sections) && profile.sections.length > 0);
assert.ok(Array.isArray(profile.editable_fields));
assert.ok(Array.isArray(profile.desired_jobs), "desired jobs must be a list");
assert.ok(Array.isArray(profile.soft_skills), "soft skills must be a list");
assert.ok(profile.validation && typeof profile.validation === "object", "validation status must be read");

// The dry run must never write: it returns the before/after and changes nothing.
const dry = payload(
  await client.callTool({ name: "update_profile", arguments: { fields: { localite: profile.personal.localite ?? "Tunis" } } }),
);
assert.equal(dry.ok, true);
assert.equal(dry.dry_run, true);
assert.ok(Array.isArray(dry.would_change));

console.log(
  JSON.stringify(
    {
      tools: names.length,
      address: profile.personal.adresse,
      postcode: profile.personal.code_postal,
      cin_file: profile.personal.cin_fichier,
      sections: profile.sections.map((section) => `${section.section}:${section.items.length}`),
      desired_jobs: (profile.desired_jobs ?? []).map((job) => `${job.code} ${job.label}`),
      soft_skills: (profile.soft_skills ?? []).length,
      validation: profile.validation,
      dry_run_fields: dry.would_change.length,
    },
    null,
    2,
  ),
);
await client.close();
