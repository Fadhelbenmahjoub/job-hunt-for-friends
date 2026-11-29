#!/usr/bin/env node
// Generate MCP client configs from servers.json so no client config is ever
// edited by hand.
//
//   npm run config
//
// Writes:
//   .mcp.json        Claude Code (project scope, picked up when this folder is opened)
//   kilo.json        Kilo (project scope, picked up when this folder is opened)
//   opencode.json    OpenCode (project scope)
//   .agents/mcp.json Freebuff / Codebuff (project scope)
//   mcp/kilo.json    the same "mcp" block, to merge into a global Kilo or OpenCode config
//   mcp/claude-desktop.json   Claude Desktop ("mcpServers" block)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "servers.json"), "utf8"));
const registry = config.servers;
const remote = config.remoteServers ?? [];
const entry = (server) => path.join(root, server.dir, "dist", "index.js");

const missing = registry.filter((server) => !fs.existsSync(entry(server)));
if (missing.length > 0) {
  console.error(`Not built yet: ${missing.map((server) => server.key).join(", ")}. Run \`npm run build\` first.`);
  process.exit(1);
}

const CLIENT_NAMES = ["claude", "kilo", "opencode", "codebuff"];
const badRemote = remote.filter(
  (server) =>
    !server.key ||
    !/^https?:\/\//.test(server.url ?? "") ||
    (server.clients ?? []).some((client) => !CLIENT_NAMES.includes(client)),
);
if (badRemote.length > 0) {
  console.error(
    `remoteServers need a key, an http(s) url and known clients (${CLIENT_NAMES.join(", ")}): ${badRemote.map((s) => s.key ?? "(no key)").join(", ")}`,
  );
  process.exit(1);
}
// `clients` limits an entry to named clients; absent means all of them.
const wants = (client) => remote.filter((server) => !server.clients || server.clients.includes(client));
// Headers are stored in the neutral ${VAR} form so servers.json holds no secret and
// no client's syntax. Each client reads environment variables its own way.
const envFor = (client, value) =>
  String(value).replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (match, name) => {
    if (client === "opencode" || client === "kilo") return `{env:${name}}`;
    if (client === "codebuff") return `$${name}`;
    return match;
  });
const headersFor = (client, server) =>
  server.headers
    ? Object.fromEntries(Object.entries(server.headers).map(([name, value]) => [name, envFor(client, value)]))
    : {};
const keyClash = remote.filter((server) => registry.some((local) => local.key === server.key));
if (keyClash.length > 0) {
  console.error(`remoteServers reuse a local key: ${keyClash.map((s) => s.key).join(", ")}`);
  process.exit(1);
}

const stdio = Object.fromEntries(
  registry.map((server) => [server.key, { command: "node", args: [entry(server)] }]),
);
// Kilo and OpenCode share one block shape; each is built for its own client so a
// `clients` scope never leaks from one file into the other.
const remoteEntry = (client, server) => ({
  type: "remote",
  url: server.url,
  enabled: true,
  timeout: server.timeout,
  ...(server.headers ? { oauth: false, headers: headersFor(client, server) } : {}),
});
const mcpFor = (client) =>
  Object.fromEntries([
    ...registry.map((server) => [
      server.key,
      { type: "local", command: ["node", entry(server)], enabled: true, timeout: server.timeout },
    ]),
    ...wants(client).map((server) => [server.key, remoteEntry(client, server)]),
  ]);
const kilo = { $schema: "https://app.kilo.ai/config.json", mcp: mcpFor("kilo") };

const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  console.log(`wrote ${path.relative(root, file)}`);
};

// OpenCode uses the same "mcp" block as Kilo, under its own schema.
const opencode = { ...kilo, $schema: "https://opencode.ai/config.json", mcp: mcpFor("opencode") };
// Codebuff / Freebuff read .agents/mcp.json: stdio servers under "mcpServers",
// and remote ones as { type: "http", url, headers } — headers support $VAR_NAME
// and ${VAR_NAME} substitution from the launching shell.
const codebuff = {
  mcpServers: Object.fromEntries([
    ...registry.map((server) => [server.key, { type: "stdio", command: "node", args: [entry(server)] }]),
    ...wants("codebuff").map((server) => [
      server.key,
      {
        type: "http",
        url: server.url,
        ...(server.headers ? { headers: headersFor("codebuff", server) } : {}),
      },
    ]),
  ]),
};
const codebuffSkipped = remote.filter((server) => server.clients && !server.clients.includes("codebuff"));
codebuff.$comment = codebuffSkipped.length
  ? `Scoped to other clients: ${codebuffSkipped.map((s) => `${s.key} (${s.clients.join(", ")})`).join("; ")}`
  : undefined;
if (!codebuff.$comment) delete codebuff.$comment;

// Claude Code and Claude Desktop take remote HTTP servers as { type: "http", url }.
const claude = {
  mcpServers: {
    ...stdio,
    ...Object.fromEntries(
      wants("claude").map((server) => [
        server.key,
        { type: "http", url: server.url, ...(server.headers ? { headers: headersFor("claude", server) } : {}) },
      ]),
    ),
  },
};

write(path.join(root, ".mcp.json"), claude);
write(path.join(root, "kilo.json"), kilo); // picked up when Kilo is opened in this folder
write(path.join(root, "opencode.json"), opencode); // picked up when OpenCode is opened in this folder
write(path.join(root, ".agents", "mcp.json"), codebuff); // picked up when Freebuff / Codebuff is opened here
write(path.join(root, "mcp", "kilo.json"), kilo);
write(path.join(root, "mcp", "claude-desktop.json"), claude);
console.log(
  `${registry.length} local servers: ${registry.map((server) => server.key).join(", ")}${
    remote.length ? `\n${remote.length} remote servers: ${remote.map((server) => server.key).join(", ")}` : ""
  }`,
);
