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
const client = new Client({ name: "concourstunisie-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((tool) => tool.name).sort();
for (const expected of [
  "get_api_info",
  "get_job",
  "get_page",
  "get_site_info",
  "latest_jobs",
  "list_categories",
  "list_jobs",
  "list_pages",
  "list_tags",
  "resolve_category",
  "search_full_text",
  "search_jobs",
  "upcoming_deadlines",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const info = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(info.ok, true);
assert.ok(info.wordpress.total_posts > 1000);

const categories = payload(await client.callTool({ name: "list_categories", arguments: { limit: 5 } }));
assert.equal(categories.ok, true);
assert.ok(categories.categories.length > 0);

const resolved = payload(
  await client.callTool({ name: "resolve_category", arguments: { query: "concours" } }),
);
assert.equal(resolved.ok, true);
assert.equal(resolved.found, true);
assert.equal(resolved.category.name, "مناظرات الوظيفة العمومية");

const itJobs = payload(
  await client.callTool({
    name: "list_jobs",
    arguments: { category: "مناظرات الوظيفة العمومية", limit: 3 },
  }),
);
assert.equal(itJobs.ok, true);
assert.ok(itJobs.results.length > 0);

const search = payload(
  await client.callTool({ name: "search_jobs", arguments: { query: "إعلامية", limit: 3 } }),
);
assert.equal(search.ok, true);
assert.ok(search.results.length > 0);
assert.ok(search.total > 0);

const first = search.results[0];
const detail = payload(await client.callTool({ name: "get_job", arguments: { id: first.id } }));
assert.equal(detail.ok, true);
assert.equal(detail.job.id, first.id);
assert.ok(detail.job.content_text.length > 0);

const deadlines = payload(
  await client.callTool({ name: "upcoming_deadlines", arguments: { days: 60, limit: 3 } }),
);
assert.equal(deadlines.ok, true);

console.log(
  JSON.stringify(
    {
      tools: names.length,
      total_posts: info.wordpress.total_posts,
      search_sample: first.title,
      deadline_sample: deadlines.results[0]?.title ?? null,
    },
    null,
    2,
  ),
);
await client.close();
