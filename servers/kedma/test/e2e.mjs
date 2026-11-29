import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
  cwd: process.cwd(),
  stderr: "inherit",
});

const client = new Client(
  { name: "kedma-tn-mcp-e2e", version: "1.0.0" },
  { capabilities: {} },
);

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
  const result = await client.callTool({ name, arguments: args });
  const text = result.content?.find((item) => item.type === "text")?.text ?? "{}";
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { result, json };
}

try {
  await client.connect(transport);
  console.log("Connected to MCP server\n");

  const tools = await client.listTools();
  check("tools/list", tools.tools.length >= 10, `${tools.tools.length} tools`);

  const latest = await call("latest_jobs", { limit: 3 });
  check("latest_jobs ok", latest.json.ok === true && latest.json.count === 3);
  check("latest_jobs urls", latest.json.results.every((item) => item.url?.startsWith("https://www.kedma.tn/")));
  const sample = latest.json.results[0];

  const search = await call("search_jobs", { query: "مناظرة", limit: 3 });
  check("search_jobs title", search.json.ok === true && search.json.count > 0, `${search.json.count} results`);

  const searchOpen = await call("search_jobs", { query: "مناظرة", status: "open", limit: 3 });
  check("search_jobs status=open", searchOpen.json.ok === true, `${searchOpen.json.count} results`);
  check(
    "search_jobs statuses valid",
    (searchOpen.json.results ?? []).every((item) => ["open", "closing_soon"].includes(item.status)),
  );

  const deep = await call("search_full_text", { query: "395", limit: 3 });
  check("search_full_text", deep.json.ok === true && deep.json.count > 0, `${deep.json.pages_fetched} pages`);

  const cats = await call("list_categories", { include_counts: false, limit: 5 });
  check("list_categories", cats.json.ok === true && cats.json.curated.length >= 5);

  const job = await call("get_job", { id: sample.id });
  check("get_job", job.json.ok === true && job.json.job.content_text.length > 100);
  check("get_job deadline", Boolean(job.json.job.deadline?.iso), job.json.job.deadline?.iso ?? "none");
  check("get_job type", Boolean(job.json.job.type), job.json.job.type);

  const comments = await call("get_comments", { post_id: sample.id, limit: 10 });
  check("get_comments", comments.json.ok === true && Array.isArray(comments.json.comments));

  const info = await call("get_blog_info", {});
  check("get_blog_info", info.json.ok === true && info.json.counts.posts > 900, `${info.json.counts.posts} posts`);

  const pages = await call("list_pages", {});
  check("list_pages", pages.json.ok === true && pages.json.count >= 5, `${pages.json.count} pages`);

  const page = await call("get_page", { title: "الأسئلة الشائعة" });
  check("get_page", page.json.ok === true && page.json.page.content_text.length > 50);

  const deadlines = await call("upcoming_deadlines", { days: 60, limit: 3, deep: false });
  check("upcoming_deadlines", deadlines.json.ok === true, `${deadlines.json.count} in window`);
  check(
    "upcoming_deadlines sorted",
    (deadlines.json.results ?? []).every((item, index, array) =>
      index === 0 ? true : (array[index - 1].deadline?.iso ?? "") <= (item.deadline?.iso ?? ""),
    ),
  );

  const bad = await call("get_job", {});
  check("error envelope", bad.result.isError === true && bad.json.ok === false && bad.json.error.code === "INVALID_INPUT");

  console.log(`\n${failures === 0 ? "ALL TESTS PASSED" : `${failures} TEST(S) FAILED`}`);
} catch (error) {
  console.error("E2E fatal:", error);
  failures += 1;
} finally {
  await client.close().catch(() => {});
}

process.exit(failures === 0 ? 0 : 1);
