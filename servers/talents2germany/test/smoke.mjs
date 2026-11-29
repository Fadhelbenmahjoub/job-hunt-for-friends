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

const info = await client.callTool({ name: "get_site_info", arguments: {} });
const infoText = info.content[0].text;
assert.ok(infoText.includes('"ok": true'), infoText);
assert.ok(infoText.includes("candidate.talents2germany.de"));
assert.ok(!infoText.includes("eyJ"), "token must not appear in output");

const profile = await client.callTool({ name: "get_profile", arguments: {} });
const p = JSON.parse(profile.content[0].text);
assert.equal(p.ok, true);
assert.ok(p.identity.candidate_id, "candidate id missing");
assert.ok(p.identity.email, "email missing");
assert.ok(Array.isArray(p.education));
assert.ok(Array.isArray(p.experiences));
assert.ok(!profile.content[0].text.includes("eyJ"), "token must not appear in output");

await client.close();
console.log("smoke tests passed");