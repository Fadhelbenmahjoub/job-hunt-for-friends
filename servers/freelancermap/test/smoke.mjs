// Live smoke test over stdio. Read-only: apply_project and reply_message are
// only exercised as dry runs, which never send anything.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

function payload(result) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("Tool returned no text content");
  return JSON.parse(text);
}

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], cwd: process.cwd(), stderr: "pipe" });
const client = new Client({ name: "freelancermap-smoke", version: "1.0.0" });
await client.connect(transport);
const call = async (name, args = {}) => payload(await client.callTool({ name, arguments: args }));

const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
for (const expected of [
  "apply_project",
  "get_account",
  "get_message",
  "get_project",
  "get_site_info",
  "list_messages",
  "list_saved_projects",
  "reply_message",
  "save_project",
  "search_projects",
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

const site = await call("get_site_info");
assert.equal(site.ok, true);
assert.equal(site.account.logged_in, true);
assert.ok(site.account.applications.monthly_limit > 0);

const search = await call("search_projects", { query: "react" });
assert.equal(search.ok, true);
assert.ok(search.cards.length > 0);
assert.ok(search.cards[0].slug);

const project = await call("get_project", { project: search.cards[0].url });
assert.equal(project.ok, true);
assert.equal(project.project.id, search.cards[0].id);
assert.ok(project.project.description.length > 50);

const messages = await call("list_messages", { limit: 5 });
assert.equal(messages.ok, true);

const saved = await call("list_saved_projects");
assert.equal(saved.ok, true);

// Dry run: validates a real payload, sends nothing. Partner (jobg8) projects are
// refused as UNSUPPORTED and prove nothing about the payload, so pick a project
// the server says is applicable; most "developer" cards are partner projects,
// "react" still has native ones.
let dry = null;
let refusal = null;
for (const card of search.cards.filter((candidate) => !candidate.applied)) {
  const detail = await call("get_project", { project: card.slug });
  if (!detail.ok) {
    refusal = detail.error?.code ?? "UNKNOWN";
    continue;
  }
  if (!detail.project.can_apply) {
    refusal = refusal ?? "NOT_APPLICABLE";
    continue;
  }
  const attempt = await call("apply_project", {
    project: card.slug,
    cover_letter:
      "Dry-run smoke test letter. This text is never submitted: it only checks that validation, quota and duplicate checks run.",
  });
  if (attempt.ok) {
    dry = attempt;
    break;
  }
  refusal = attempt.error?.code ?? "UNKNOWN";
}
assert.ok(
  dry
    ? dry.status === "dry_run"
    : ["UNSUPPORTED", "ALREADY_APPLIED", "JOB_CLOSED", "APPLICATION_REJECTED", "RATE_LIMITED", "NOT_APPLICABLE"].includes(refusal),
  `apply dry run neither validated a payload nor refused for a known reason: ${refusal}`,
);

const invalid = await call("get_project", { project: "not a slug" });
assert.equal(invalid.ok, false);
assert.equal(invalid.error.code, "INVALID_INPUT");

console.log(
  JSON.stringify(
    {
      tools: names.length,
      membership: site.account.membership,
      applications_remaining: site.account.applications.remaining,
      search_total: search.total,
      first: search.cards[0].title,
      conversations: messages.total,
      apply_dry_run: dry ? dry.status : refusal,
    },
    null,
    2,
  ),
);
await client.close();
