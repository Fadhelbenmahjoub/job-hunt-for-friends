#!/usr/bin/env node
// Read-only sweep of one job board: many keyword searches, several pages each,
// minus every job you already applied to (matched by job id against your receipts).
// Prints compact "id | title | company | location" lines of IT-looking jobs.
//
//   npm run sweep -- tanitjobs
//   npm run sweep -- keejob --pages 3 --queries "react,laravel,devops"
//   npm run sweep -- tunisiejob --all          (no IT title filter)
//   npm run sweep -- bayt --seniors            (also show senior/lead/manager titles, hidden by default)
//
// It never calls an apply tool. Judge the output yourself: read each plausible job with the
// server's get_job and check seniority before applying (docs/PLAYBOOK.md, daily routine).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { receiptDir } from "job-application-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "servers.json"), "utf8")).servers;
const argv = process.argv.slice(2);
const key = argv.find((arg) => !arg.startsWith("--"));
const option = (name, fallback) => {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? fallback : argv[index + 1];
};
const server = registry.find((item) => item.key === key || path.basename(item.dir) === key);
if (!server) {
  console.error(`usage: npm run sweep -- <server> [--pages 2] [--queries "a,b"] [--all]\nservers: ${registry.map((item) => item.key).join(", ")}`);
  process.exit(2);
}

const DEFAULT_QUERIES = [
  "informatique", "développeur", "developpeur web", "ingénieur logiciel", "ingénieur informatique", "full stack", "backend",
  "frontend", "react", "node", "php", "laravel", "python", "java", "javascript", "typescript", "angular", "flutter", "mobile",
  "devops", "cloud", "sysadmin", "administrateur système", "réseau", "cybersécurité", "data", "intelligence artificielle",
  "machine learning", "qa", "chef de projet it", "software engineer", "web developer",
];
const queries = option("queries", "") ? option("queries", "").split(",").map((q) => q.trim()).filter(Boolean) : DEFAULT_QUERIES;
const pages = Math.max(1, Number(option("pages", "2")));

const IT = /d[ée]velop|program|full ?stack|back-?end|front-?end|web|software|logiciel|informatiq|\bit\b|devops|cloud|data|\bia\b|intelligence artificielle|machine|python|java|react|node|php|laravel|symfony|angular|vue|flutter|mobile|syst[èe]me|r[ée]seau|network|cyber|\bqa\b|test|erp|odoo|wordpress|sysadmin|infrastructure|analyste|engineer/i;
const NOT = /g[ée]nie civil|\bcivil\b|m[ée]canique|mechanical|[ée]lectri|thermique|hydraulique|agronome|commercial|comptab|chauffeur|infirmi|pharmac|logisticien|magasin|vendeur|h[ée]bergement|stage|pfe|formateur|enseignant|technicien|\bqa\/?qc\b|qaqc|quality (control|assurance|engineer|inspector)|inspector|inspecteur|sales|account executive|recruit/i;
// His profile is three years of experience: leadership and staff-level titles waste an application.
// `--seniors` keeps them (some boards use "senior" for anyone with a few years).
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|head of|director|architect|vp|chief|directeur|responsable|chef de|architecte)\b/i;

const applied = new Set();
const dir = receiptDir(server.portal ?? server.key);
if (fs.existsSync(dir)) {
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    try {
      const receipt = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      if (receipt.job?.id != null) applied.add(String(receipt.job.id));
    } catch {
      // not a receipt
    }
  }
}

const cwd = path.join(root, server.dir);
const client = new Client({ name: "sweep", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(cwd, "dist", "index.js")], cwd, stderr: "pipe" }));

const jobs = new Map();
let failures = 0;
for (const query of queries) {
  for (let page = 1; page <= pages; page += 1) {
    try {
      const result = await client.callTool({ name: "search_jobs", arguments: { query, limit: 30, page } });
      const text = result?.content?.find((item) => item.type === "text")?.text ?? "{}";
      const data = JSON.parse(text);
      if (data.ok === false) { failures += 1; break; }
      const cards = data.cards ?? data.jobs ?? data.results ?? [];
      for (const card of cards) jobs.set(String(card.id), card);
      if (cards.length < 30) break;
    } catch {
      failures += 1;
      break;
    }
  }
}
await client.close();

const open = [...jobs.values()].filter((card) => !applied.has(String(card.id)) && !card.applied && !card.closed && !card.expired);
const keepSeniors = argv.includes("--seniors");
const shown = argv.includes("--all")
  ? open
  : open.filter((card) => IT.test(card.title ?? "") && !NOT.test(card.title ?? "") && (keepSeniors || !SENIOR.test(card.title ?? "")));
console.log(`${server.key}: ${queries.length} queries x ${pages} pages, ${jobs.size} distinct jobs, ${applied.size} already applied, ${open.length} open and new, ${shown.length} shown${failures ? `, ${failures} failed calls` : ""}`);
for (const card of shown) console.log(`${card.id} | ${String(card.title ?? "").slice(0, 80)} | ${String(card.company ?? "").slice(0, 28)} | ${String(card.location ?? "").slice(0, 24)}`);
