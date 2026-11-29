import { spawn } from "node:child_process";
import { resolve } from "node:path";
import readline from "node:readline";

const entry = resolve(process.env.MCP_CWD ?? process.cwd(), process.env.MCP_ENTRY ?? "dist/index.js");
const child = spawn(process.execPath, [entry], {
  cwd: process.env.MCP_CWD ?? process.cwd(),
  stdio: ["pipe", "pipe", "pipe"],
});

let failures = 0;
let stdoutLines = 0;
const pending = new Map();
const stderr = [];

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const rl = readline.createInterface({ input: child.stdout });
rl.on("line", (line) => {
  stdoutLines += 1;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    failures += 1;
    console.error(`FAIL non-JSON stdout line: ${line.slice(0, 200)}`);
    return;
  }
  if (message.id !== undefined && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});

child.stderr.on("data", (chunk) => stderr.push(String(chunk)));

function request(id, method, params) {
  const promise = new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      rejectPromise(new Error(`Timeout waiting for response ${id} (${method})`));
    }, 30_000);
    pending.set(id, (message) => {
      clearTimeout(timer);
      resolvePromise(message);
    });
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  return promise;
}

function notify(method, params) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
}

try {
  const init = await request(1, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "raw-protocol-audit", version: "1.0.0" },
  });
  check("initialize result", Boolean(init.result?.protocolVersion), init.result?.protocolVersion);
  check("server info", init.result?.serverInfo?.name === "kedma-tn-mcp", init.result?.serverInfo?.name);
  check("tools capability", Boolean(init.result?.capabilities?.tools));

  notify("notifications/initialized");

  const tools = await request(2, "tools/list", {});
  check("tools/list", Array.isArray(tools.result?.tools) && tools.result.tools.length === 11, `${tools.result?.tools?.length} tools`);

  const call = await request(3, "tools/call", {
    name: "latest_jobs",
    arguments: { limit: 2 },
  });
  const payloadText = call.result?.content?.find((item) => item.type === "text")?.text ?? "{}";
  const payload = JSON.parse(payloadText);
  check("tools/call latest_jobs", payload.ok === true && payload.count === 2);
  check("tools/call content type", call.result?.content?.[0]?.type === "text");

  const ping = await request(4, "ping", {});
  check("ping", JSON.stringify(ping.result) === "{}");

  const unknownMethod = await request(5, "does/not/exist", {});
  check("unknown method error", unknownMethod.error?.code === -32601, String(unknownMethod.error?.code));

  const unknownTool = await request(6, "tools/call", { name: "nope", arguments: {} });
  check("unknown tool error", Boolean(unknownTool.error) || unknownTool.result?.isError === true);

  const badArgs = await request(7, "tools/call", { name: "get_job", arguments: {} });
  const badPayload = JSON.parse(badArgs.result?.content?.[0]?.text ?? "{}");
  check("tool error envelope", badArgs.result?.isError === true && badPayload.error?.code === "INVALID_INPUT");

  child.stdin.end();
  const exitCode = await new Promise((resolveExit) => child.on("exit", resolveExit));
  check("clean exit on stdin close", exitCode === 0, `code ${exitCode}`);
  check("stderr has ready log", stderr.join("").includes("ready on stdio"));

  console.log(`\n${failures === 0 ? "PROTOCOL AUDIT PASSED" : `${failures} PROTOCOL CHECK(S) FAILED`} (${stdoutLines} stdout lines)`);
} catch (error) {
  console.error("Protocol audit fatal:", error);
  failures += 1;
  child.kill();
} finally {
  rl.close();
}

process.exit(failures === 0 ? 0 : 1);
