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
const client = new Client({ name: "tunisiejob-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((tool) => tool.name).sort();
for (const expected of [
  "apply_job",
  "get_account",
  "get_api_info",
  "get_apply_form",
  "get_job",
  "get_profile",
  "get_profile_options",
  "get_site_info",
  "list_applications",
  "search_jobs",
  "search_skills",
  "update_profile",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true, `get_site_info failed: ${JSON.stringify(site)}`);
assert.ok(site.total_jobs > 0, "TunisieJob should expose open offers");
assert.equal(site.logged_in, true);

const api = payload(await client.callTool({ name: "get_api_info", arguments: {} }));
assert.equal(api.ok, true);
assert.ok(api.apply_flow.length >= 3);

const search = payload(
  await client.callTool({
    name: "search_jobs",
    arguments: { query: "react", internal_only: true, limit: 5 },
  }),
);
assert.equal(search.ok, true);
assert.ok(search.cards.length > 0, "expected at least one internal react offer");

const card = search.cards[0];
assert.equal(card.internal, true);
const job = payload(
  await client.callTool({ name: "get_job", arguments: { id: card.id, max_description_chars: 800 } }),
);
assert.equal(job.ok, true);
assert.equal(job.job.id, card.id);
assert.equal(job.job.internal, true);

const form = payload(
  await client.callTool({ name: "get_apply_form", arguments: { job_id: card.id } }),
);
assert.equal(form.ok, true);
assert.equal(form.form.has_csrf, true);
assert.equal(form.form.applicant.email, "candidate@example.com");

const profile = payload(await client.callTool({ name: "get_profile", arguments: {} }));
assert.equal(profile.ok, true);
assert.ok(profile.profile.completion >= 60, "profile should be usable for applications");
assert.equal(profile.profile.governorate, "Sousse");

const account = payload(await client.callTool({ name: "get_account", arguments: {} }));
assert.equal(account.ok, true);
assert.equal(account.profile.location, "Sousse Khezama");

const applications = payload(
  await client.callTool({ name: "list_applications", arguments: {} }),
);
assert.equal(applications.ok, true);

const options = payload(
  await client.callTool({
    name: "get_profile_options",
    arguments: { governorate: "Sousse" },
  }),
);
assert.equal(options.ok, true);
assert.ok(options.governorates.includes("Sousse"));
assert.ok(options.localities.Sousse.length > 10);

const skills = payload(
  await client.callTool({
    name: "search_skills",
    arguments: { query: "application web", limit: 5 },
  }),
);
assert.equal(skills.ok, true);
assert.ok(skills.matches.length > 0);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      total_jobs: site.total_jobs,
      applications_total: applications.total,
      profile_completion: profile.profile.completion,
      search_sample: card.title,
      skill_sample: skills.matches[0],
    },
    null,
    2,
  ),
);

await client.close();
