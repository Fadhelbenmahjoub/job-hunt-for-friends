import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "indeed-smoke", version: "1.0.0" });
await client.connect(transport);
const tools = await client.listTools();
const names = tools.tools.map((t) => t.name).sort();
for (const expected of ["get_api_info","get_job","get_pay_preference","get_profile","get_site_info","list_applications","search_jobs","set_pay_preference"]) {
  assert.ok(names.includes(expected), `missing ${expected}`);
}
const site = payload(await client.callTool({ name: "get_site_info", arguments: {} }));
assert.equal(site.ok, true);
const pay = payload(await client.callTool({ name: "get_pay_preference", arguments: {} }));
assert.equal(pay.ok, true);
const search = payload(await client.callTool({ name: "search_jobs", arguments: { query: "software engineer", location: "Tunisia", limit: 3 } }));
assert.equal(search.ok, true);
assert.ok(search.jobs.length > 0);
const job = payload(await client.callTool({ name: "get_job", arguments: { key: search.jobs[0].key } }));
assert.equal(job.ok, true);
const apps = payload(await client.callTool({ name: "list_applications", arguments: {} }));
assert.equal(apps.ok, true);
console.log(JSON.stringify({ tools: names.length, pay: pay.minimum_pay, sample: search.jobs[0].title, applications: apps.total }, null, 2));
await client.close();
