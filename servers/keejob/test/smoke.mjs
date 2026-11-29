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
const client = new Client({ name: "keejob-smoke", version: "1.0.0" });
await client.connect(transport);
const tools = await client.listTools();
const names = tools.tools.map((t) => t.name).sort();
for (const expected of [
  "apply_job",
  "create_cover_letter",
  "favorite_job",
  "get_account",
  "get_api_info",
  "get_form",
  "get_job",
  "get_profile",
  "get_site_info",
  "list_applications",
  "list_cover_letters",
  "list_documents",
  "list_favorites",
  "search_jobs",
  "set_main_cv",
  "update_profile",
  "upload_document",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true);
assert.equal(site.logged_in, true);

const account = payload(await client.callTool({ name: "get_account", arguments: {} }));
assert.equal(account.ok, true);
assert.ok(account.documents.length > 0);
assert.ok(account.profile.completion > 0);

const search = payload(
  await client.callTool({ name: "search_jobs", arguments: { query: "développeur", limit: 3 } }),
);
assert.equal(search.ok, true);
assert.ok(search.jobs.length > 0);

const job = payload(
  await client.callTool({ name: "get_job", arguments: { id: search.jobs[0].id } }),
);
assert.equal(job.ok, true);
assert.equal(job.job.id, search.jobs[0].id);

const form = payload(
  await client.callTool({ name: "get_form", arguments: { section: "personal" } }),
);
assert.equal(form.ok, true);
assert.ok(form.form.fields.length > 0);
assert.ok(form.form.fields.some((f) => f.name === "first_name"));

const docs = payload(await client.callTool({ name: "list_documents", arguments: {} }));
assert.equal(docs.ok, true);

const apps = payload(await client.callTool({ name: "list_applications", arguments: {} }));
assert.equal(apps.ok, true);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      total_jobs: site.total_jobs,
      profile_completion: account.profile.completion,
      documents: account.documents.length,
      applications: apps.total,
      search_sample: search.jobs[0].title,
    },
    null,
    2,
  ),
);
await client.close();
