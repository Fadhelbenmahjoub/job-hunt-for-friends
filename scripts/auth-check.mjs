#!/usr/bin/env node
// Login matrix: ask every authenticated server who it is, without touching any
// application or message. Browser-driven servers are queried one at a time.
//
//   npm run check:auth
//
// Output names the server, whether its session answers as signed in, and the fix
// when it does not. Cookie values, tokens and passwords are never printed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "servers.json"), "utf8")).servers;
const only = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));

async function browserUp() {
  try {
    const response = await fetch(process.env.JOB_HUNT_BROWSER_URL || "http://127.0.0.1:7788/health", {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function flagFrom(payload) {
  if (!payload || typeof payload !== "object") return "unknown";
  for (const key of ["logged_in", "authenticated", "signed_in", "ok"]) {
    if (typeof payload[key] === "boolean") return payload[key] ? "yes" : "no";
    if (typeof payload[key] === "string") return payload[key];
  }
  return "unknown";
}

function identifierFrom(payload) {
  if (!payload || typeof payload !== "object") return "";
  const account = payload.account ?? payload.user ?? payload.profile ?? {};
  return (
    account.email ??
    account.name ??
    payload.name ??
    payload.email ??
    payload.candidate?.name ??
    payload.page ??
    payload.site ??
    ""
  );
}

async function probe(server) {
  const cwd = path.join(root, server.dir);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(cwd, "dist", "index.js")],
    cwd,
    stderr: "pipe",
  });
  const client = new Client({ name: "auth-check", version: "1.0.0" });
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    const names = new Set(tools.tools.map((tool) => tool.name));
    const tool = names.has("get_site_info") ? "get_site_info" : names.has("get_account") ? "get_account" : null;
    if (!tool) return { key: server.key, auth: server.auth, state: "no probe tool", who: "", fix: "" };
    const result = await client.callTool({ name: tool, arguments: {} });
    const text = result.content?.find((item) => typeof item.text === "string")?.text ?? "";
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!payload || payload.ok === false) {
      const code = payload?.error?.code ?? "ERROR";
      const message = String(payload?.error?.message ?? "no JSON answer").slice(0, 90);
      return {
        key: server.key,
        auth: server.auth,
        state: `fail ${code}`,
        who: message,
        fix: code === "SESSION_EXPIRED" ? "sign in in the controlled browser, then retry" : "see the error above",
      };
    }
    return {
      key: server.key,
      auth: server.auth,
      state: flagFrom(payload),
      who: String(identifierFrom(payload)).slice(0, 60),
      fix: "",
    };
  } catch (error) {
    return {
      key: server.key,
      auth: server.auth,
      state: "fail",
      who: String(error?.message ?? error).slice(0, 90),
      fix: server.auth === "browser" ? "start the controller with `npm run browser`" : "check the cookie file and sign in again",
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

const hasBrowser = await browserUp();
const rows = [];
const targets = registry.filter((server) => {
  if (server.auth === "none") return false;
  return only.length === 0 || only.includes(server.key);
});

if (!hasBrowser && targets.some((server) => server.auth === "browser")) {
  console.warn("Browser controller is down; browser-driven servers will be reported as failures.");
}

for (const server of targets) {
  // One at a time: browser servers share a single tab.
  rows.push(await probe(server));
}

console.table(rows);
const broken = rows.filter((row) => !["yes", "true", "ok"].includes(String(row.state).toLowerCase()));
if (broken.length > 0) {
  console.error(`\n${broken.length} server(s) not confirmed signed in.`);
  process.exit(1);
}
console.log("\nEvery authenticated server answered as signed in.");
