#!/usr/bin/env node
// Scan a job-board MCP for relevant, still-open offers the candidate has not
// applied to yet. Read-only: it never calls apply_job.
//
//   node scripts/scan-jobs.mjs servers/tanitjobs "react,node,laravel" [--limit 20] [--max 40]
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const argv = process.argv.slice(2);
const dirArg = argv[0];
const queries = (argv[1] ?? "").split(",").map((q) => q.trim()).filter(Boolean);
const flag = (name, fallback) => {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? fallback : Number(argv[index + 1]);
};
const limit = flag("limit", 20);
const max = flag("max", 40);
const countryIndex = argv.findIndex((arg) => arg === "--country" || arg.startsWith("--country="));
const country =
  countryIndex === -1
    ? undefined
    : argv[countryIndex].includes("=")
      ? argv[countryIndex].split("=")[1]
      : argv[countryIndex + 1];

if (!dirArg || queries.length === 0) {
  console.error('usage: node scripts/scan-jobs.mjs <server-dir> "query1,query2" [--limit 20] [--max 40]');
  process.exit(2);
}

const cwd = path.resolve(process.cwd(), dirArg);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(cwd, "dist", "index.js")],
  cwd,
  stderr: "pipe",
});
const client = new Client({ name: "scan-jobs", version: "1.0.0" });
await client.connect(transport);

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("tool returned no text");
  const parsed = JSON.parse(text);
  if (parsed.ok === false) throw new Error(parsed.error?.message ?? "tool failed");
  return parsed;
}

const call = async (name, args) => payload(await client.callTool({ name, arguments: args }));

const ids = new Map();
for (const query of queries) {
  try {
    const found = await call("search_jobs", { query, keywords: query, limit, country });
    const cards = found.cards ?? found.jobs ?? found.results ?? [];
    for (const card of cards) {
      const id = Number(card.id);
      if (!Number.isFinite(id)) continue;
      const entry = ids.get(id) ?? { id, hits: [], card };
      if (!entry.hits.includes(query)) entry.hits.push(query);
      ids.set(id, entry);
    }
    console.log(`search "${query}": ${cards.length} cards (${found.total ?? "?"} total)`);
  } catch (error) {
    console.log(`search "${query}": FAILED ${error.message}`);
  }
}

const open = [];
for (const entry of [...ids.values()].slice(0, max)) {
  let job;
  try {
    job = (await call("get_job", { id: entry.id })).job;
  } catch (error) {
    open.push({ id: entry.id, error: error.message, hits: entry.hits });
    continue;
  }
  if (!job) continue;
  open.push({
    id: entry.id,
    title: job.title,
    company: job.company,
    location: job.location,
    applied: job.applied ?? null,
    expired: job.expired ?? null,
    closed: job.closed ?? null,
    hits: entry.hits,
    skills: job.skills ?? null,
    apply_url: job.apply_url ?? null,
  });
}

// Portals differ: TanitJobs exposes applied/expired, Keejob exposes closed.
// A field that is absent means "unknown", not "not usable".
const candidates = open.filter(
  (job) => job.applied !== true && job.expired !== true && job.closed !== true && !job.error,
);
console.log(
  JSON.stringify(
    {
      scanned: open.length,
      already_applied: open.filter((job) => job.applied === true).length,
      unapplied: candidates,
    },
    null,
    2,
  ),
);
await client.close();
