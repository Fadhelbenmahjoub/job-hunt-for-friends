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
const client = new Client({ name: "emploitunisie-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((tool) => tool.name).sort();
for (const expected of [
  "apply_job",
  "find_jobs_to_apply",
  "get_api_info",
  "get_apply_form",
  "get_company",
  "get_job",
  "get_profile",
  "get_session",
  "get_site_info",
  "list_applications",
  "preview_application",
  "search_jobs",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

// get_api_info is static on purpose: the smoke test must pass without network.
const api = payload(await client.callTool({ name: "get_api_info", arguments: {} }));
assert.equal(api.ok, true);
assert.equal(api.site, "https://www.emploitunisie.com");
assert.equal(api.routes.search, "/recherche-jobs-tunisie?keys={query}&page={n}");
assert.ok(Array.isArray(api.flows) && api.flows.length >= 4);

const profile = payload(await client.callTool({ name: "get_profile", arguments: {} }));
assert.equal(profile.ok, true);
assert.ok(profile.profile.email.includes("@"));
assert.equal(profile.profile.first_name.length > 0, true);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      site: api.site,
      profile_email_domain: profile.profile.email.split("@")[1],
      receipt_dir: profile.receipt_dir,
    },
    null,
    2,
  ),
);
await client.close();
