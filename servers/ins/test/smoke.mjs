import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(__dirname, "..", "dist", "index.js");

const transport = new StdioClientTransport({ command: "node", args: [serverPath] });
const client = new Client({ name: "smoke", version: "1.0.0" });
await client.connect(transport);

const list = await client.callTool({ name: "list_plans", arguments: {} });
assert.ok(list.content?.length);
const parsed = JSON.parse(list.content[0].text);
assert.equal(parsed.ok, true);
assert.ok(parsed.count >= 1);

const detail = await client.callTool({ name: "get_plan", arguments: { code: parsed.plans[0].code } });
const d = JSON.parse(detail.content[0].text);
assert.equal(d.ok, true);
assert.ok(d.plan.title);

await client.close();
console.log("smoke tests passed");