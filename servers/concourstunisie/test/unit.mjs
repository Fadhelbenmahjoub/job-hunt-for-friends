import assert from "node:assert/strict";
import {
  computeStatus,
  extractDeadline,
  extractDeadlineFromText,
} from "../dist/domain/deadline.js";
import { extractAnchors, stripHtml, normalizeForSearch } from "../dist/domain/html.js";

const now = new Date("2026-11-14T12:00:00Z");

assert.equal(
  extractDeadlineFromText("آخر أجل 25 نوفمبر: ديوان الأراضي الدولية", "title", now)?.iso,
  "2026-11-25",
);
assert.equal(
  extractDeadlineFromText("آخر أجل للتسجيل 24 نوفمبر 2026", "title", now)?.iso,
  "2026-11-24",
);
assert.equal(
  extractDeadlineFromText("date limite : 30/11/2026", "title", now)?.iso,
  "2026-11-30",
);
assert.equal(
  extractDeadlineFromText("آخر أجل 3 ديسمبر: مناظرة", "title", now)?.iso,
  "2026-12-03",
);
assert.equal(
  extractDeadlineFromText("غلق الترشح يوم 30 نوفمبر 2026", "content", now)?.iso,
  "2026-11-30",
);
assert.equal(
  extractDeadlineFromText("ندوة حول التشغيل يوم 20 نوفمبر 2026", "title", now),
  null,
);
assert.equal(
  extractDeadline({ title: "آخر أجل 25 نوفمبر", excerpt: "التفاصيل", now })?.source,
  "title",
);

assert.equal(computeStatus("2026-11-13", now).status, "closed");
assert.equal(computeStatus("2026-11-17", now).status, "closing_soon");
assert.equal(computeStatus("2026-12-30", now).status, "open");
assert.equal(computeStatus(null, now).status, "unknown");

assert.equal(stripHtml("<p>Hello&nbsp;<b>world</b></p>"), "Hello world");
assert.deepEqual(
  extractAnchors('<a href="/apply">Postuler</a>', "https://example.com/job").map((a) => a.url),
  ["https://example.com/apply"],
);

// Deadline wording this site uses beyond the plain "آخر أجل" seen in titles.
assert.equal(
  extractDeadlineFromText("آخر آجال الترشح 15 ديسمبر 2026", "title", now)?.iso,
  "2026-12-15",
);
assert.equal(
  extractDeadlineFromText("غلق باب الترشح يوم 5 جانفي 2027", "content", now)?.iso,
  "2027-01-05",
);

// Arabic folding: authors write the same word with different letter shapes, and
// category lookup must not care which one they used.
assert.equal(normalizeForSearch("المناظرات المفتوحة"), normalizeForSearch("المناظرات المفتوحه"));
assert.equal(normalizeForSearch("إعلامية"), normalizeForSearch("اعلاميه"));
assert.equal(normalizeForSearch("مناظرات  الوظيفة"), "مناظرات الوظيفه");

console.log("unit tests passed");
