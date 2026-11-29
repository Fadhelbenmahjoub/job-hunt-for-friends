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
const client = new Client({ name: "tanitjobs-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((tool) => tool.name).sort();
for (const expected of [
  "apply_job",
  "get_account",
  "get_api_info",
  "get_apply_form",
  "get_job",
  "get_site_info",
  "latest_jobs",
  "list_applications",
  "list_saved_jobs",
  "save_job",
  "search_jobs",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true);
assert.equal(site.logged_in, true);
assert.ok(site.total_jobs > 0);

const account = payload(await client.callTool({ name: "get_account", arguments: {} }));
assert.equal(account.ok, true);
assert.equal(account.profile.email, "candidate@example.com");
assert.ok(account.profile.resume_id > 0);

const search = payload(
  await client.callTool({
    name: "search_jobs",
    arguments: { query: "développeur", limit: 10 },
  }),
);
assert.equal(search.ok, true);
assert.ok(search.cards.length > 0);

const job = payload(
  await client.callTool({ name: "get_job", arguments: { id: search.cards[0].id } }),
);
assert.equal(job.ok, true);
assert.equal(job.job.id, search.cards[0].id);

const applications = payload(
  await client.callTool({ name: "list_applications", arguments: {} }),
);
assert.equal(applications.ok, true);
assert.ok(applications.total >= 1);

// Pick a live listing that still has a form: an applied or closed one answers
// ALREADY_APPLIED/JOB_EXPIRED instead, which the tool reports correctly but
// which proves nothing about the form parser.
let form = null;
for (const card of search.cards) {
  const candidate = payload(
    await client.callTool({ name: "get_apply_form", arguments: { job_id: card.id } }),
  );
  if (candidate.ok === true && candidate.form?.email) {
    form = candidate;
    break;
  }
}
assert.ok(form, "no open listing with an application form in the search sample");
assert.equal(form.form.email, "candidate@example.com");
assert.ok(form.form.resumes.length > 0);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      total_jobs: site.total_jobs,
      applications: applications.total,
      search_sample: search.cards[0].title,
      apply_form_email: form.form.email,
    },
    null,
    2,
  ),
);
await client.close();

