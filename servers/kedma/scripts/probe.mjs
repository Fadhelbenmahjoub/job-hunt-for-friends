#!/usr/bin/env node
const BASE = "https://www.kedma.tn";

async function get(path) {
  const response = await fetch(`${BASE}${path}`, {
    headers: {
      Accept: "application/json, text/html;q=0.9, */*;q=0.8",
      "Accept-Language": "ar,fr;q=0.9,en;q=0.8",
      "User-Agent": "kedma-tn-mcp-probe/1.0.0 (+https://www.kedma.tn)",
    },
  });
  const text = await response.text();
  return { status: response.status, text, contentType: response.headers.get("content-type") };
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const report = {
  probed_at: new Date().toISOString(),
  site: BASE,
  checks: {},
};

const summary = parse((await get("/feeds/posts/summary?alt=json&max-results=1")).text);
const feed = summary?.feed ?? {};
const latest = Array.isArray(feed.entry) ? feed.entry[0] : feed.entry;
report.checks.feed_summary = {
  total_posts: feed["openSearch$totalResults"]?.$t ?? null,
  labels: feed.category?.length ?? null,
  latest_title: latest?.title?.$t?.slice(0, 100) ?? null,
  latest_id: /post-(\d+)/.exec(latest?.id?.$t ?? "")?.[1] ?? null,
};

const cap = parse((await get("/feeds/posts/summary?alt=json&max-results=200")).text);
const capEntries = cap?.feed?.entry;
report.checks.feed_cap = {
  requested: 200,
  returned: Array.isArray(capEntries) ? capEntries.length : 0,
  expected_cap: 79,
};

const latestId = report.checks.feed_summary.latest_id;
if (latestId) {
  const post = parse((await get(`/feeds/posts/default/${latestId}?alt=json`)).text);
  const entry = post?.entry ?? (Array.isArray(post?.feed?.entry) ? post.feed.entry[0] : null);
  const content = entry?.content?.$t ?? "";
  report.checks.single_post = {
    shape: post?.entry ? "entry-object" : "feed.entry",
    content_chars: content.length,
    has_end_date: /end-date\s*=/i.test(content),
  };
}

const pages = parse((await get("/feeds/pages/default?alt=json&max-results=50")).text);
report.checks.pages = {
  count: pages?.feed?.entry?.length ?? 0,
  titles: (pages?.feed?.entry ?? []).map((entry) => entry.title?.$t).filter(Boolean),
};

const comments = parse((await get("/feeds/comments/default?alt=json&max-results=1")).text);
report.checks.comments = {
  total: comments?.feed?.["openSearch$totalResults"]?.$t ?? null,
};

const search = await get("/search?q=concours&max-results=20");
const searchHtml = search.text;
report.checks.html_search = {
  status: search.status,
  articles: (searchHtml.match(/<article\b/g) ?? []).length,
  has_cursor: /data-load=/.test(searchHtml),
  full_text: searchHtml.includes("entry-excerpt"),
};

const sitemap = await get("/sitemap.xml");
report.checks.sitemap = {
  status: sitemap.status,
  pages: (sitemap.text.match(/<sitemap>/g) ?? []).length,
};

report.drift_warnings = [];
if (report.checks.feed_cap.returned !== 79) {
  report.drift_warnings.push("Feed cap changed; update LIMITS.feedPageSize and docs.");
}
if (!report.checks.single_post?.has_end_date) {
  report.drift_warnings.push("Latest post has no end-date; deadline markup may have changed.");
}
if (!report.checks.html_search.has_cursor) {
  report.drift_warnings.push("HTML search pagination cursor not found; inspect /search markup.");
}

console.log(JSON.stringify(report, null, 2));
process.exit(report.drift_warnings.length === 0 ? 0 : 2);
