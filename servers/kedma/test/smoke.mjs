import { fetchFeed, fetchPages, fetchCommentTotal } from "../dist/client/feed.js";
import { toCard } from "../dist/domain/normalize.js";

let failures = 0;
function check(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const feed = await fetchFeed({ mode: "summary", maxResults: 5 });
check("feed total", (feed.total ?? 0) > 900, `${feed.total} posts`);
check("feed entries", feed.entries.length === 5);
const cards = feed.entries.map((entry) => toCard(entry));
check("cards have urls", cards.every((card) => card.url.startsWith("https://www.kedma.tn/")));
check("cards have ids", cards.every((card) => Boolean(card.id)));

const pages = await fetchPages();
check("pages feed", pages.length >= 5, `${pages.length} pages`);

const comments = await fetchCommentTotal();
check("comments feed", comments >= 0, `${comments} comments`);

console.log(`\n${failures === 0 ? "SMOKE TEST PASSED" : `${failures} SMOKE CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
