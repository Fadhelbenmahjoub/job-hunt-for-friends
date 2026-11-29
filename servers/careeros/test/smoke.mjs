// Live smoke test over stdio through the signed-in controlled browser. Read-only.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text content");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "careeros-smoke", version: "1.0.0" });
await client.connect(transport);
const call = async (name, args = {}) => payload(await client.callTool({ name, arguments: args }));

const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
for (const expected of ["get_job", "get_profile", "get_site_info", "list_tracker", "mark_applied", "save_job", "search_jobs"]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = await call("get_site_info");
assert.equal(site.ok, true, JSON.stringify(site.error));
assert.equal(site.account.logged_in, true);
assert.ok(!JSON.stringify(site).includes("eyJ"), "no token may appear in tool output");

const profile = await call("get_profile");
assert.equal(profile.ok, true);

const search = await call("search_jobs", { query: "developer" });
assert.equal(search.ok, true);
assert.ok(search.cards.length > 0);

const remote = await call("search_jobs", { query: "developer", work_mode: "Remote" });
assert.ok(remote.total <= search.total);

const job = await call("get_job", { job_id: search.cards[0].id });
assert.equal(job.ok, true);
assert.equal(job.job.id, search.cards[0].id);
assert.ok(job.job.description.length > 30);

const tracker = await call("list_tracker");
assert.equal(tracker.ok, true);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      account: site.account.name,
      profile_completeness: profile.profile.completeness_percent,
      search_total: search.total,
      remote_total: remote.total,
      first: `${search.cards[0].title} @ ${search.cards[0].company}`,
      apply_link: Boolean(job.job.apply_url || job.job.apply_email),
      tracker_entries: tracker.total,
    },
    null,
    2,
  ),
);
await client.close();
