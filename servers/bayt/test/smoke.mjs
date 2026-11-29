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
const client = new Client({ name: "bayt-smoke", version: "1.0.0" });
await client.connect(transport);
const tools = await client.listTools();
const names = tools.tools.map((t) => t.name).sort();
for (const expected of [
  "apply_job",
  "get_account",
  "get_api_info",
  "get_apply_form",
  "get_cv",
  "get_cv_form",
  "get_job",
  "get_site_info",
  "list_applications",
  "search_jobs",
  "update_cv",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true);
assert.equal(site.logged_in, true);
assert.ok(site.cv_reference);

const cv = payload(await client.callTool({ name: "get_cv", arguments: {} }));
assert.equal(cv.ok, true);
assert.ok(cv.cv.completion > 0);

const search = payload(
  await client.callTool({ name: "search_jobs", arguments: { query: "software engineer", limit: 10 } }),
);
assert.equal(search.ok, true);
assert.ok(search.jobs.length > 0);

const job = payload(
  await client.callTool({ name: "get_job", arguments: { id: search.jobs[0].id } }),
);
assert.equal(job.ok, true);
assert.equal(job.job.id, search.jobs[0].id);

// Use a listing Bayt still shows an Easy Apply form for. A fixed id ages into
// "already applied" or "closed", which used to make a healthy server look broken.
// When every card in the sample is already applied to, the specific refusal
// (never a generic upstream failure) is what the test checks.
let form = null;
let lastRefusal = null;
for (const card of search.jobs.filter((candidate) => candidate.easy_apply !== false)) {
  const candidate = payload(
    await client.callTool({ name: "get_apply_form", arguments: { job_id: card.id } }),
  );
  if (candidate.ok === true && candidate.form?.email) {
    form = candidate;
    break;
  }
  lastRefusal = candidate.error?.code ?? "UNKNOWN";
}
if (form) {
  assert.equal(form.form.email, "candidate@example.com");
} else {
  assert.ok(
    ["ALREADY_APPLIED", "JOB_CLOSED", "APPLICATION_REJECTED", "EXTERNAL_APPLICATION"].includes(lastRefusal),
    `apply form failed for a reason that is not a job state: ${lastRefusal}`,
  );
}

const cvForm = payload(
  await client.callTool({ name: "get_cv_form", arguments: { form_name: "targetJob" } }),
);
assert.equal(cvForm.ok, true);
assert.ok(cvForm.form.fields.length > 0);

const apps = payload(await client.callTool({ name: "list_applications", arguments: {} }));
assert.equal(apps.ok, true);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      cv_reference: site.cv_reference,
      completion: cv.cv.completion,
      applications: apps.total,
      search_sample: search.jobs[0].title,
      apply_form_email: form ? form.form.email : null,
      apply_form_refusal: form ? null : lastRefusal,
    },
    null,
    2,
  ),
);
await client.close();
