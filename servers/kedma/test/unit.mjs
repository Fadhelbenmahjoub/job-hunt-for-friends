import { extractDeadlineFromTitle, extractDeadlineFromHtml, normalizeDeadlineIso, extractPositions } from "../dist/domain/deadline.js";
import { computeStatus, normalizeTunisDateInput } from "../dist/domain/dates.js";
import { detectType, resolveCategory } from "../dist/domain/taxonomy.js";
import { decodeEntities, htmlToText, normalizeForMatch, upscaleBloggerImage } from "../dist/domain/text.js";
import { parseSearchHtml, extractNextCursor } from "../dist/client/search.js";
import { buildFeedUrl, extractPostIdFromHtml } from "../dist/client/feed.js";

let failures = 0;
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`PASS ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(name, condition, detail = "") {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

eq(
  "title deadline: آخر أجل 13 ديسمبر 2026",
  extractDeadlineFromTitle("مناظرات ... : انتداب 42 عوناً آخر أجل 13 ديسمبر 2026")?.iso,
  "2026-12-13T23:59:59+01:00",
);
eq(
  "title deadline: آخر أجل : 08 ديسمبر 2026",
  extractDeadlineFromTitle("انتداب 5 أعوان آخر أجل : 08 ديسمبر 2026")?.iso,
  "2026-12-08T23:59:59+01:00",
);
eq(
  "title deadline: آخر أجل للتسجيل 15 نوفمبر 2026",
  extractDeadlineFromTitle("انتداب القيمين العامين آخر أجل للتسجيل 15 نوفمبر 2026")?.iso,
  "2026-11-15T23:59:59+01:00",
);
eq(
  "title deadline: Tunisian month جانفي",
  extractDeadlineFromTitle("مناظرة خارجية آخر أجل 31 جانفي 2027")?.iso,
  "2027-01-31T23:59:59+01:00",
);
eq(
  "title deadline: French clôture",
  extractDeadlineFromTitle("Concours ONTT clôture le 13 décembre 2026")?.iso,
  "2026-12-13T23:59:59+01:00",
);
eq("title deadline: none", extractDeadlineFromTitle("مناظرة بدون تاريخ"), null);

eq(
  "structured end-date",
  extractDeadlineFromHtml('<div class="job" end-date="2026-12-13T23:59:59"><p class="status"></p></div>')?.iso,
  "2026-12-13T23:59:59+01:00",
);
eq(
  "structured end-date date-only",
  extractDeadlineFromHtml('<div class="job" end-date="2026-12-13"></div>')?.iso,
  "2026-12-13T23:59:59+01:00",
);
eq(
  "structured end-date without tz",
  normalizeDeadlineIso("2026-12-13T18:30:00"),
  "2026-12-13T18:30:00+01:00",
);

eq("positions: انتداب 42 عوناً", extractPositions("مناظرات ... : انتداب 42 عوناً وإطاراً"), 42);
eq("positions: 103 أعوان", extractPositions("مناظرة الشركة التونسية للبنك لانتداب 103 أعوان"), 103);
eq("positions: rdv 55 سائق", extractPositions("انتداب 55 سائق حافلة"), 55);
eq("positions: year is not headcount", extractPositions("إعلان انتداب 2026"), null);
eq("positions: year before action", extractPositions("مناظرة 2026 لانتداب 65 عون"), 65);
eq("positions: large intake", extractPositions("انتداب 1602 أعوان تسيير"), 1602);

eq("status open", computeStatus("2099-01-01T00:00:00+01:00").status, "open");
eq("status closed", computeStatus("2020-01-01T00:00:00+01:00").status, "closed");
eq("status unknown", computeStatus(null).status, "unknown");

eq("date input start of day", normalizeTunisDateInput("2026-12-13", "start"), "2026-12-13T00:00:00+01:00");
eq("date input end of day", normalizeTunisDateInput("2026-12-13", "end"), "2026-12-13T23:59:59+01:00");
eq("date input time no seconds", normalizeTunisDateInput("2026-12-13T18:30", "end"), "2026-12-13T18:30:00+01:00");
eq("date input offset preserved", normalizeTunisDateInput("2026-12-13T18:30:00Z", "end"), "2026-12-13T18:30:00Z");
eq("date input empty", normalizeTunisDateInput(undefined, "end"), undefined);

eq("type concours", detectType(["Concours", "Offres d'emploi"], "مناظرة الصوناد"), "concours");
eq("type results", detectType(["نتائج مناظرات"], "نتائج مناظرة 2026"), "results");
eq("type stage", detectType(["stage"], "تربصات صيفية"), "stage");
eq("type abroad", detectType(["عروض الشغل بالخارج"], "فرص عمل في كندا"), "abroad");
eq("resolve alias", resolveCategory("concours"), "Concours");
eq("resolve Arabic", resolveCategory("مناظرة"), "Concours");
eq("resolve unknown passthrough", resolveCategory("Ministère X"), "Ministère X");

eq("decode entities", decodeEntities("A &#1611; B &amp; C &#8230; &nbsp;D"), "A ً B & C …  D");
ok("htmlToText", htmlToText("<p>Hello <b>world</b></p><p>Second</p>").includes("Hello world"));
ok("htmlToText removes script", !htmlToText("<p>Keep</p><script>alert(1)</script>").includes("alert"));
eq("normalize Arabic", normalizeForMatch("  مناظرةٌ  "), normalizeForMatch("مناظره"));
eq(
  "upscale image",
  upscaleBloggerImage("https://blogger.googleusercontent.com/img/x/s72-c/a.jpg", 320),
  "https://blogger.googleusercontent.com/img/x/s320/a.jpg",
);

const article = `
<article class='blog-post hentry index-post post-0'>
  <span class='entry-category'>خدمة</span>
  <a class='entry-image-link' href='https://www.kedma.tn/2025/10/Concours%20Tunisie.html'>
    <span class='entry-thumb' data-image='https://blogger.googleusercontent.com/img/x/s72-c/a.png'></span>
  </a>
  <h2 class='entry-title'>
    <a class='entry-title-link' href='https://www.kedma.tn/2025/10/Concours%20Tunisie.html' rel='bookmark'>Concours et Offres d'emploi</a>
  </h2>
  <div class='entry-meta'><time class='published' datetime='2025-10-01T00:05:00+01:00'>10/01/2025</time></div>
  <p class='entry-excerpt excerpt'>Concours et offres d&#39;emploi en Tunisie&#8230;</p>
</article>`;

const parsed = parseSearchHtml(article);
eq("search parser count", parsed.length, 1);
eq("search parser title", parsed[0]?.title, "Concours et Offres d'emploi");
eq("search parser date", parsed[0]?.published, "2025-10-01T00:05:00+01:00");
eq("search parser snippet", parsed[0]?.snippet, "Concours et offres d'emploi en Tunisie…");

const cursor = extractNextCursor(
  `<a class='load-more' data-load='https://www.kedma.tn/search?q=concours&amp;updated-max=2026-04-10T20%3A37%3A00%2B01%3A00&amp;max-results=20&amp;start=10&amp;by-date=false'>more</a>`,
);
ok("next cursor decoded", Boolean(cursor) && !cursor.includes("&amp;"), cursor ?? "none");

const feedUrl = buildFeedUrl({ mode: "summary", label: "Offres d'emploi", maxResults: 500, startIndex: 80, q: "مناظرة" });
ok("feed url caps max-results", feedUrl.includes("max-results=79"), feedUrl);
ok("feed url encodes label", feedUrl.includes("Offres%20d'emploi") || feedUrl.includes("Offres+d%27emploi"), feedUrl);
ok("feed url includes start index", feedUrl.includes("start-index=80"));

eq(
  "post id from page",
  extractPostIdFromHtml(`<script>'postId': '3775166062292818872'</script>`),
  "3775166062292818872",
);

console.log(`\n${failures === 0 ? "ALL UNIT TESTS PASSED" : `${failures} UNIT TEST(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
