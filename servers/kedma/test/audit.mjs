import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
  cwd: process.cwd(),
  stderr: "inherit",
});

const client = new Client({ name: "kedma-audit", version: "1.0.0" }, { capabilities: {} });
let failures = 0;

function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function call(name, args = {}) {
  const started = Date.now();
  const result = await client.callTool({ name, arguments: args });
  const elapsed = Date.now() - started;
  const text = result.content?.find((item) => item.type === "text")?.text ?? "{}";
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { parse_error: true, raw: text.slice(0, 500) };
  }
  return { result, json, elapsed };
}

const TYPES = new Set(["concours", "emploi", "stage", "results", "news", "abroad", "other"]);
const STATUSES = new Set(["open", "closing_soon", "closed", "unknown"]);

function validCard(card) {
  return (
    typeof card.title === "string" &&
    card.title.length > 0 &&
    /^https:\/\/www\.kedma\.tn\//.test(card.url) &&
    Array.isArray(card.categories) &&
    TYPES.has(card.type) &&
    STATUSES.has(card.status) &&
    (card.deadline === null ||
      (typeof card.deadline?.iso === "string" && ["structured", "title"].includes(card.deadline?.source))) &&
    (card.days_remaining === null || typeof card.days_remaining === "number")
  );
}

function validEnvelope(json) {
  return (
    json.ok === true &&
    typeof json.count === "number" &&
    Array.isArray(json.results) &&
    (json.next_page === null || typeof json.next_page === "number")
  );
}

try {
  await client.connect(transport);
  console.log("Connected\n");

  // --- schema surface ---
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name).sort();
  const expected = [
    "get_blog_info",
    "get_comments",
    "get_job",
    "get_page",
    "latest_jobs",
    "list_categories",
    "list_jobs",
    "list_pages",
    "search_full_text",
    "search_jobs",
    "upcoming_deadlines",
  ];
  check("all 11 tools present", JSON.stringify(names) === JSON.stringify(expected), names.join(","));
  check(
    "every tool has object schema",
    listed.tools.every((tool) => tool.inputSchema?.type === "object"),
  );
  check(
    "every tool is read-only",
    listed.tools.every((tool) => tool.annotations?.readOnlyHint === true),
  );

  // --- listing ---
  const latest = await call("latest_jobs", { limit: 5 });
  check("latest_jobs envelope", validEnvelope(latest.json) && latest.json.count === 5);
  check("latest_jobs cards valid", latest.json.results.every(validCard));
  check("latest_jobs sorted", latest.json.results.every((item, i, a) => i === 0 || a[i - 1].published >= item.published));
  const sample = latest.json.results[0];

  const page1 = await call("list_jobs", { category: "concours", limit: 3, page: 1 });
  const page2 = await call("list_jobs", { category: "concours", limit: 3, page: 2 });
  check("list_jobs pagination", validEnvelope(page1.json) && validEnvelope(page2.json) && page2.json.page === 2);
  check(
    "list_jobs pages do not overlap",
    !page2.json.results.some((item) => page1.json.results.some((other) => other.url === item.url)),
  );

  const unknownCategory = await call("list_jobs", { category: "zzz-no-such-label-zzz", limit: 3 });
  check("unknown category is empty", unknownCategory.json.ok === true && unknownCategory.json.count === 0);

  const oldest = await call("list_jobs", { limit: 3, order: "oldest" });
  check(
    "list_jobs oldest order",
    oldest.json.ok === true &&
      oldest.json.results.every((item, i, a) => i === 0 || a[i - 1].published <= item.published),
  );

  const since = await call("list_jobs", { posted_since: "2026-11-01", limit: 5 });
  check(
    "list_jobs posted_since",
    since.json.ok === true &&
      since.json.results.every((item) => item.published >= "2026-11-01"),
    `${since.json.count} results`,
  );

  const range = await call("list_jobs", { posted_since: "2026-11-01", posted_before: "2026-11-13", limit: 50 });
  const rangeFrom = new Date("2026-11-01T00:00:00+01:00").getTime();
  const rangeTo = new Date("2026-11-13T23:59:59+01:00").getTime();
  check(
    "list_jobs date range",
    range.json.ok === true &&
      range.json.results.length > 0 &&
      range.json.results.every((item) => {
        const time = new Date(item.published).getTime();
        return time >= rangeFrom && time <= rangeTo;
      }),
    `${range.json.count} results`,
  );

  const open = await call("list_jobs", { status: "open", limit: 5 });
  check("list_jobs status=open", open.json.ok === true && open.json.results.every((item) => item.status === "open"));

  const unknown = await call("list_jobs", { status: "unknown", limit: 5 });
  check(
    "list_jobs status=unknown",
    unknown.json.ok === true && unknown.json.results.every((item) => item.status === "unknown"),
  );

  const beyond = await call("list_jobs", { limit: 3, page: 999 });
  check("list_jobs beyond last page", beyond.json.ok === true && beyond.json.count === 0 && beyond.json.next_page === null);

  const categoryStatus = await call("search_jobs", { category: "Concours", status: "open", limit: 3 });
  check(
    "search_jobs category+status",
    categoryStatus.json.ok === true && categoryStatus.json.results.every((item) => item.status === "open"),
  );

  const oldestQuery = await call("search_jobs", { query: "مناظرة", order: "oldest", limit: 3 });
  check(
    "search_jobs oldest order",
    oldestQuery.json.ok === true &&
      oldestQuery.json.results.every((item, i, a) => i === 0 || a[i - 1].published <= item.published),
  );

  // --- search ---
  const titleSearch = await call("search_jobs", { query: "مناظرة", limit: 3 });
  check("search_jobs Arabic title", validEnvelope(titleSearch.json) && titleSearch.json.count > 0);

  const frenchSearch = await call("search_jobs", { query: "concours", limit: 3 });
  check("search_jobs French title", validEnvelope(frenchSearch.json) && frenchSearch.json.count > 0);

  const deep = await call("search_jobs", { query: "395", limit: 3, deep: true });
  check("search_jobs deep", validEnvelope(deep.json) && deep.json.count > 0);

  const noResults = await call("search_jobs", { query: "zzzz-no-such-term-zzzz", limit: 3 });
  check("search_jobs no results", noResults.json.ok === true && noResults.json.count === 0);

  const missingQuery = await call("search_jobs", { limit: 3 });
  check(
    "search_jobs requires query/category",
    missingQuery.result.isError === true && missingQuery.json.error?.code === "INVALID_INPUT",
  );

  const deadlineFilter = await call("search_jobs", { query: "مناظرة", deadline_before: "2026-12-31", limit: 5 });
  check(
    "search_jobs deadline_before",
    deadlineFilter.json.ok === true &&
      deadlineFilter.json.results.every((item) => item.deadline && item.deadline.iso <= "2026-12-31T23:59:59"),
  );

  const sameDay = await call("search_jobs", {
    query: "الديوان الوطني التونسي للسياحة",
    deadline_before: "2026-12-13",
    limit: 10,
  });
  check(
    "deadline_before includes same-day deadline",
    sameDay.json.ok === true && sameDay.json.results.some((item) => item.deadline?.iso.startsWith("2026-12-13")),
    sameDay.json.results?.[0]?.deadline?.iso ?? "none",
  );

  const deadlineOrder = await call("list_jobs", { order: "deadline", limit: 5 });
  check(
    "list_jobs deadline order",
    deadlineOrder.json.ok === true &&
      deadlineOrder.json.results.every(
        (item, i, a) => i === 0 || (a[i - 1].deadline?.iso ?? "9999") <= (item.deadline?.iso ?? "9999"),
      ),
  );

  const fullText = await call("search_full_text", { query: "مناظرة", limit: 3 });
  check("search_full_text", validEnvelope(fullText.json) && fullText.json.count > 0);
  check(
    "search_full_text pages",
    fullText.json.results.every((item) => item.id === null && item.url.startsWith("https://www.kedma.tn/")),
  );

  const emptyFullText = await call("search_full_text", { query: "", limit: 3 });
  check("search_full_text rejects empty", emptyFullText.result.isError === true);

  // --- detail ---
  const job = await call("get_job", { id: sample.id });
  check("get_job by id", job.json.ok === true && job.json.job.id === sample.id);
  check("get_job content text", job.json.job.content_text.length > 100 && !/<[a-z]+>/i.test(job.json.job.content_text));
  check("get_job deadline view", job.json.job.deadline === null || job.json.job.deadline.source === "structured");
  check("get_job author", typeof job.json.job.author === "string");
  check("get_job arrays", Array.isArray(job.json.job.images) && Array.isArray(job.json.job.attachments) && Array.isArray(job.json.job.apply_links));

  const byUrl = await call("get_job", { url: sample.url });
  check("get_job by url", byUrl.json.ok === true && byUrl.json.job.id === sample.id);

  const missingId = await call("get_job", { id: "999999999999999999" });
  check("get_job missing id", missingId.result.isError === true, missingId.json.error?.code);

  const foreignUrl = await call("get_job", { url: "https://example.com/x" });
  check("get_job foreign url", foreignUrl.result.isError === true && foreignUrl.json.error?.code === "INVALID_INPUT");

  const noArgs = await call("get_job", {});
  check("get_job no args", noArgs.result.isError === true && noArgs.json.error?.code === "INVALID_INPUT");

  const withHtml = await call("get_job", { id: sample.id, include_html: true, max_content_chars: 500 });
  check("get_job include_html", withHtml.json.ok === true && typeof withHtml.json.job.content_html === "string");
  check("get_job truncation", withHtml.json.job.content_text.length <= 501, `${withHtml.json.job.content_text.length} chars`);
  check(
    "get_job truncation metadata",
    withHtml.json.job.content_truncated === true && withHtml.json.job.content_chars > 500,
    `${withHtml.json.job.content_chars} chars`,
  );

  // --- deadlines ---
  const upcoming = await call("upcoming_deadlines", { days: 45, limit: 8 });
  check("upcoming_deadlines", upcoming.json.ok === true && upcoming.json.count > 0);
  const now = Date.now();
  const windowEnd = now + 45 * 86400000;
  check(
    "upcoming_deadlines window",
    upcoming.json.results.every((item) => {
      const t = new Date(item.deadline.iso).getTime();
      return t >= now && t <= windowEnd;
    }),
  );
  check(
    "upcoming_deadlines sorted",
    upcoming.json.results.every((item, i, a) => i === 0 || a[i - 1].deadline.iso <= item.deadline.iso),
  );

  const expired = await call("upcoming_deadlines", { days: 30, limit: 5, include_expired: true, deep: false });
  check("upcoming_deadlines include_expired", expired.json.ok === true);

  // --- taxonomy ---
  const categories = await call("list_categories", { include_counts: true, min_count: 20, limit: 10 });
  check("list_categories counts", categories.json.ok === true && categories.json.total_labels > 1000);
  check(
    "list_categories min_count",
    categories.json.top_labels.every((item) => item.count >= 20),
  );
  check(
    "list_categories curated",
    categories.json.curated.length >= 6 && categories.json.curated.every((item) => item.count === null || item.count >= 0),
  );

  const categoriesNoCounts = await call("list_categories", { include_counts: false, limit: 5 });
  check(
    "list_categories without counts",
    categoriesNoCounts.json.ok === true && categoriesNoCounts.json.curated.every((item) => item.count === null),
  );

  // --- comments ---
  const comments = await call("get_comments", { post_id: "4608152214931055906", limit: 10 });
  check("get_comments", comments.json.ok === true && comments.json.count > 0);
  check("get_comments fields", comments.json.comments.every((item) => item.author && item.text && item.published));

  const commentsByUrl = await call("get_comments", { url: sample.url, limit: 10 });
  check("get_comments by url", commentsByUrl.json.ok === true && commentsByUrl.json.post_id === sample.id);

  const commentsNoArgs = await call("get_comments", {});
  check("get_comments no args", commentsNoArgs.result.isError === true);

  // --- blog info / pages ---
  const info = await call("get_blog_info", {});
  check(
    "get_blog_info counts",
    info.json.ok === true && info.json.counts.posts > 900 && info.json.counts.pages === 9 && info.json.counts.labels > 1000,
    `${info.json.counts?.posts}/${info.json.counts?.pages}/${info.json.counts?.labels}`,
  );

  const pages = await call("list_pages", {});
  check("list_pages", pages.json.ok === true && pages.json.count === 9);

  const faq = await call("get_page", { title: "الأسئلة الشائعة" });
  check("get_page by title", faq.json.ok === true && faq.json.page.content_text.length > 50);
  check(
    "get_page truncation metadata",
    typeof faq.json.page.content_chars === "number" && typeof faq.json.page.content_truncated === "boolean",
  );
  const faqUrl = await call("get_page", { url: faq.json.page.url });
  check("get_page by url", faqUrl.json.ok === true && faqUrl.json.page.title === faq.json.page.title);
  const normalized = faq.json.page.url.replace("https://", "http://") + "/";
  const faqNormalized = await call("get_page", { url: normalized });
  check("get_page url normalization", faqNormalized.json.ok === true);
  const noPage = await call("get_page", { title: "zzz-no-such-page-zzz" });
  check("get_page not found", noPage.result.isError === true && noPage.json.error?.code === "NOT_FOUND");

  // --- concurrency ---
  const parallel = await Promise.all(
    Array.from({ length: 5 }, (_, index) => call("latest_jobs", { limit: 2 + index })),
  );
  check(
    "concurrent calls",
    parallel.every((entry) => entry.json.ok === true && entry.json.count >= 2),
  );

  // --- decode check ---
  const allTitles = latest.json.results.map((item) => item.title).join(" ");
  check("entities decoded", !allTitles.includes("&#") && !allTitles.includes("&amp;"));

  console.log(`\n${failures === 0 ? "AUDIT PASSED" : `${failures} AUDIT CHECK(S) FAILED`}`);
} catch (error) {
  console.error("Audit fatal:", error);
  failures += 1;
} finally {
  await client.close().catch(() => {});
}

process.exit(failures === 0 ? 0 : 1);
