#!/usr/bin/env node
// Generic stdio MCP caller: run one tool against any local MCP server folder.
//
//   npm run call -- <server-dir> <tool-name> ['{"json":"args"}']
//
// Example:
//   node scripts/mcp-call.mjs servers/tanitjobs get_account
//   node scripts/mcp-call.mjs servers/tanitjobs search_jobs '{"query":"react"}'
import path from "node:path";
import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [dirArg, tool, argsArg] = process.argv.slice(2);
if (!dirArg || !tool) {
  console.error("usage: npm run call -- <server-dir> <tool> [json-args]");
  process.exit(2);
}

const cwd = path.resolve(process.cwd(), dirArg);
let args = {};
if (argsArg) {
  if (argsArg.startsWith("@")) {
    const file = path.resolve(process.cwd(), argsArg.slice(1));
    args = JSON.parse(await readFile(file, "utf8"));
  } else {
    try {
      args = JSON.parse(argsArg);
    } catch {
      // PowerShell strips bare double quotes, so also accept `key=value,...`
      // where every value is parsed as JSON when possible.
      args = {};
      for (const pair of argsArg.split(",")) {
        const index = pair.indexOf("=");
        if (index < 1) continue;
        const key = pair.slice(0, index).trim();
        const raw = pair.slice(index + 1).trim();
        if (!key) continue;
        try {
          args[key] = JSON.parse(raw);
        } catch {
          args[key] = raw;
        }
      }
      if (Object.keys(args).length === 0) {
        console.error("invalid JSON args and no key=value pairs found");
        process.exit(2);
      }
    }
  }
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(cwd, "dist", "index.js")],
  cwd,
  stderr: "pipe",
});
const client = new Client({ name: "mcp-call", version: "1.0.0" });
await client.connect(transport);

try {
  // Tools that drive the browser (several page loads, form fills) take longer than the SDK's 60 s default.
  // MCP_CALL_TIMEOUT_MS overrides the 5-minute default.
  const timeout = Number(process.env.MCP_CALL_TIMEOUT_MS) || 300_000;
  const result = await client.callTool({ name: tool, arguments: args }, undefined, { timeout });
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (result?.isError) {
    console.error(text ?? JSON.stringify(result));
    process.exitCode = 1;
  } else if (text) {
    try {
      console.log(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      console.log(text);
    }
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
} finally {
  await client.close();
}
