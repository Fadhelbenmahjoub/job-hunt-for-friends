import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
  cwd: process.cwd(),
  stderr: "inherit",
});

const client = new Client({ name: "kedma-tn-mcp-extended", version: "1.0.0" }, { capabilities: {} });
let failures = 0;

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function call(name, args) {
  const started = Date.now();
  const result = await client.callTool({ name, arguments: args });
  const elapsed = Date.now() - started;
  const text = result.content?.find((item) => item.type === "text")?.text ?? "{}";
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { result, json, elapsed };
}

try {
  await client.connect(transport);

  const latest = await call("latest_jobs", { limit: 1 });
  const sample = latest.json.results[0];

  const byUrl = await call("get_job", { url: sample.url });
  check("get_job by URL", byUrl.json.ok === true && byUrl.json.job.id === sample.id, `${byUrl.elapsed} ms`);

  const cats = await call("list_categories", { include_counts: true, limit: 10 });
  const concours = cats.json.curated?.find((item) => item.label === "Concours");
  check("list_categories counts", cats.json.ok === true && concours?.count > 300, `Concours=${concours?.count}, ${cats.elapsed} ms`);
  check("list_categories labels", cats.json.total_labels > 1000, `${cats.json.total_labels} labels`);

  const catSearch = await call("search_jobs", { category: "Concours", limit: 2 });
  check("search_jobs category", catSearch.json.ok === true && catSearch.json.count > 0);

  const combo = await call("search_jobs", { query: "مناظرة", category: "Concours", limit: 2 });
  check("search_jobs query+category", combo.json.ok === true && combo.json.count > 0, `${combo.json.count} results`);

  const page2 = await call("list_jobs", { category: "Concours", page: 2, limit: 3 });
  check("list_jobs page 2", page2.json.ok === true && page2.json.count === 3 && page2.json.page === 2);

  const deep = await call("upcoming_deadlines", { days: 120, limit: 5, deep: true });
  check("upcoming_deadlines deep", deep.json.ok === true && deep.json.count > 0, `${deep.elapsed} ms, enriched=${deep.json.enriched?.checked}`);
  check(
    "deep deadlines are future",
    (deep.json.results ?? []).every((item) => item.deadline?.iso && ["open", "closing_soon"].includes(item.status)),
  );

  const structured = await call("get_job", { id: sample.id });
  check(
    "get_job structured deadline",
    structured.json.ok === true && structured.json.job.deadline?.source === "structured",
    structured.json.job?.deadline?.label ?? "none",
  );

  const commentsPost = await call("get_comments", { post_id: "4608152214931055906", limit: 20 });
  check("get_comments non-empty", commentsPost.json.ok === true && commentsPost.json.count > 0, `${commentsPost.json.count} comments`);

  const fullPage2 = await call("search_full_text", { query: "concours", page: 2, limit: 5, max_pages: 3 });
  check("search_full_text page 2", fullPage2.json.ok === true && fullPage2.json.results.length > 0, `${fullPage2.json.results.length} results`);

  const pageByUrl = await call("get_page", { url: "https://www.kedma.tn/p/recherche.html" }).catch(() => null);
  if (pageByUrl) {
    check("get_page invalid/valid URL handled", pageByUrl.result.isError === true || pageByUrl.json.ok === true);
  }

  const badUrl = await call("get_job", { url: "https://example.com/not-kedma" });
  check("get_job rejects non-kedma URL", badUrl.result.isError === true);

  console.log(`\n${failures === 0 ? "ALL EXTENDED TESTS PASSED" : `${failures} EXTENDED TEST(S) FAILED`}`);
} catch (error) {
  console.error("Extended fatal:", error);
  failures += 1;
} finally {
  await client.close().catch(() => {});
}

process.exit(failures === 0 ? 0 : 1);
