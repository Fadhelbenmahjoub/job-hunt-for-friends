// Live smoke test over stdio. Read-only: apply_job is only called as a dry run.
// Searching, reading jobs and the apply dry run need no login; the account call
// is allowed to answer SESSION_EXPIRED when the browser is not signed in.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text content");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "tunisiefreelance-smoke", version: "1.0.0" });
await client.connect(transport);
const call = async (name, args = {}) => payload(await client.callTool({ name, arguments: args }));

const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
for (const expected of ["apply_job", "get_account", "get_job", "get_site_info", "list_applications", "save_job", "search_jobs"]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const search = await call("search_jobs", { search: "web", category: "web-development", limit: 5 });
assert.equal(search.ok, true);
assert.ok(search.total > 0 && search.cards.length > 0);
assert.ok(search.cards[0].slug);

const job = await call("get_job", { job: search.cards[0].url });
assert.equal(job.ok, true);
assert.equal(job.job.id, search.cards[0].id);
assert.ok(job.job.description.length > 20);

const dry = await call("apply_job", {
  job: search.cards[0].slug,
  cover_letter: "Dry-run smoke test letter. This text is never submitted: it only checks validation and the payload.",
  rate: 500,
  delivery_days: 7,
});
if (dry.ok) {
  assert.equal(dry.status, "dry_run");
  assert.equal(dry.payload.proposedRate.amount, 500);
} else {
  assert.ok(["ALREADY_APPLIED", "JOB_CLOSED", "MISSING_ANSWERS"].includes(dry.error.code), `unexpected: ${dry.error.code}`);
}

const site = await call("get_site_info");
assert.equal(site.ok, true);
assert.ok(!JSON.stringify(site).includes("eyJ"), "no token may appear in tool output");

console.log(
  JSON.stringify(
    {
      tools: names.length,
      jobs_total: search.total,
      first: search.cards[0].title,
      units_cost: job.job.units_cost,
      apply_dry_run: dry.ok ? dry.status : dry.error.code,
      signed_in: site.account.logged_in,
    },
    null,
    2,
  ),
);
await client.close();
