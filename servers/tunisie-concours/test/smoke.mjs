import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "tunisie-concours-smoke", version: "1.0.0" });
await client.connect(transport);

const tools = await client.listTools();
const names = tools.tools.map((t) => t.name).sort();
for (const expected of ["get_site_info", "list_jobs", "latest_jobs", "search_jobs", "get_job", "upcoming_deadlines", "list_employers", "list_niveaux", "list_gouvernorats"]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const info = JSON.parse((await client.callTool({ name: "get_site_info", arguments: {} })).content[0].text);
assert.equal(info.ok, true);
assert.ok(info.open_concours > 0);

const list = JSON.parse((await client.callTool({ name: "list_jobs", arguments: { limit: 3 } })).content[0].text);
assert.equal(list.ok, true);
assert.ok(list.items.length > 0);
assert.ok(list.total >= list.items.length);

const first = list.items[0];
const detail = JSON.parse((await client.callTool({ name: "get_job", arguments: { id: first.id } })).content[0].text);
assert.equal(detail.ok, true);
assert.equal(detail.job.id, first.id);
assert.ok(detail.job.title);

const deadlines = JSON.parse((await client.callTool({ name: "upcoming_deadlines", arguments: { days: 60, limit: 3 } })).content[0].text);
assert.equal(deadlines.ok, true);

console.log(JSON.stringify({ tools: names.length, open: info.open_concours, sample: first.title }, null, 2));
await client.close();