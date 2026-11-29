// Live, read-only smoke test over stdio: searches the real public boards.
// At least one board must answer; a single failing board is reported, not fatal.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text content");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "remoteboards-smoke", version: "1.0.0" });
await client.connect(transport);
const call = async (name, args = {}) => payload(await client.callTool({ name, arguments: args }));

const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
for (const expected of ["get_job", "get_site_info", "search_jobs"]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const info = await call("get_site_info");
assert.equal(info.ok, true);
assert.equal(info.sources.length, 4);

const search = await call("search_jobs", { query: "developer", limit: 15 });
assert.equal(search.ok, true, JSON.stringify(search));
assert.ok(search.sources.some((source) => source.ok), "at least one board must answer");
assert.ok(search.jobs.length > 0, "a plain 'developer' search should find something");
for (const job of search.jobs) {
  assert.ok(job.id.includes(":") && job.title && job.url.startsWith("http") && job.apply_url.startsWith("http"), `bad card: ${JSON.stringify(job)}`);
  assert.notEqual(job.eligible_for_tunisia, false, "ineligible jobs are hidden by default");
}
const dates = search.jobs.map((job) => job.posted ?? "");
assert.deepEqual(dates, [...dates].sort().reverse(), "newest first");

const detail = await call("get_job", { id: search.jobs[0].id });
assert.equal(detail.ok, true);
assert.ok(detail.job.description.length > 20, "description present");

const bad = await call("get_job", { id: "nonsense" });
assert.equal(bad.ok, false);
assert.equal(bad.error.code, "INVALID_INPUT");

console.log(
  JSON.stringify(
    {
      tools: names.length,
      sources: search.sources,
      total: search.total,
      first: `${search.jobs[0].source}: ${search.jobs[0].title} (${search.jobs[0].company})`,
    },
    null,
    2,
  ),
);
await client.close();
