# Kedma.TN — API Discoveries (living log)

This file is append-only. Every new verified discovery gets a dated entry at the bottom
and the summary table at the top is refreshed.

Last verified: 2026-11-14 (Africa/Tunis)

## 0. Site identity

| Field | Value |
|---|---|
| Canonical URL | https://www.kedma.tn/ |
| Platform | Blogger (`<meta content='blogger' name='generator'>`) |
| Blog ID | `5010153579380875274` |
| Feed ID | `tag:blogger.com,1999:blog-5010153579380875274` |
| Theme | Templateify "OnePress" derivative, RTL |
| Locale | `ar` (RTL), bilingual Arabic/French content |
| Contact | contact@kedma.tn |
| Analytics | GA4 `G-PP8GJSKLZT`, UA-153493543-1 |
| PWA manifest | `https://awaliabdessalem.github.io/awali.github.io/manifest.json` |
| Search provider | Blogger search + custom `search.js` AJAX widget |
| Custom scripts | `endjob.js`, `search.js`, `articles.js`, `redrect.js`, `pdf.js`, `imsakiya.js` (all on `awaliabdessalem.github.io`) |

## 1. Feed endpoints (public, no auth)

Base: `https://www.kedma.tn/feeds`

### 1.1 Post list

```
GET /feeds/posts/default?alt=json&max-results=79&start-index=1
GET /feeds/posts/summary?alt=json&max-results=79&start-index=1
```

- `default` = full HTML content per entry (`content.$t`).
- `summary` = ~400-char excerpt (`summary.$t`) + `media$thumbnail` + `thr$total`.
- Response: `{version, encoding, feed:{...}}`, `feed.entry` is an **array or absent**.
- 967 posts total (`feed.openSearch$totalResults.$t`).
- **Max 79 entries per request** (see §4.1).
- `start-index` is 1-based; `start-index=1000` returns no `entry`.

Entry shape (summary):

```
{
  id: { $t: "tag:blogger.com,1999:blog-...post-<postId>" },
  published: { $t: "2026-11-13T11:30:00.000+01:00" },
  updated:   { $t: "..." },
  category: [ { term: "Concours" }, ... ],
  title:   { type: "text", $t: "..." },
  summary: { $t: "..." },              // summary feed only
  content: { type: "html", $t: "..." },// default feed only
  link: [
    { rel: "replies", href: "https://www.kedma.tn/feeds/<postId>/comments/default" },
    { rel: "replies", href: "https://www.kedma.tn/<path>#comment-form" },
    { rel: "edit",    href: "https://www.blogger.com/feeds/<blogId>/posts/default/<postId>" },
    { rel: "self",    href: "https://www.blogger.com/feeds/<blogId>/posts/default/<postId>" },
    { rel: "alternate", href: "https://www.kedma.tn/<path>" }   // canonical post URL
  ],
  author: [ { name: { $t: "Unknown" }, email: {...} } ],
  media$thumbnail: { url: "https://blogger.googleusercontent.com/.../s72-c/...", width, height },
  thr$total: { $t: "0" }   // comment count
}
```

### 1.2 Label feed

```
GET /feeds/posts/default/-/<urlencoded label>?alt=json&max-results=79
GET /feeds/posts/summary/-/<urlencoded label>?alt=json&max-results=0
```

- Label path is URL-encoded (Arabic labels work).
- `max-results=0` returns no entries but **does** return
  `feed.openSearch$totalResults.$t` = exact post count for the label.
- Verified counts: `Concours`=361, `Offres d'emploi`=319, `عروض الشغل`=268,
  `مناظرة خارجية`=138.

### 1.3 Search on feeds (`q`)

```
GET /feeds/posts/default?alt=json&q=<term>&max-results=50
```

- **Title-only.** Body-only terms do not match.
- `openSearch$totalResults` is broken for `q` queries (returned `1` while 50 entries
  matched). Ignore it and paginate until empty.
- No relevance ranking observed; feed `orderby` still applies (`published` default,
  `updated` supported).
- `q` **combines with a label path**: `/feeds/posts/summary/-/Concours?q=مناظرة`
  returns only Concours posts whose title matches. Verified 2026-11-14.

### 1.4 Single post

```
GET /feeds/posts/default/<postId>?alt=json
```

- Response is `{version, encoding, entry:{...}}` — **`entry` is an object, not an array**.
- Same fields as a list entry, including full `content.$t`.
- Verified with post `3775166062292818872` (86,844 bytes, 56,188 chars of content).

### 1.5 Static pages

```
GET /feeds/pages/default?alt=json&max-results=50
```

- 9 pages. Titles include:
  - تحويل صورة ل PDF - Convertir une photo en PDF
  - الأسئلة الشائعة حول مناظرات وعروض الشغل في تونس (Concours Tunisie)
  - التسجيل والترسيم عن بعد للسنة الدراسية 2025/2024
  - روابط مواقع مفيدة
  - Recherche
- Same entry shape as posts, full `content`.

### 1.6 Comments

```
GET /feeds/comments/default?alt=json&max-results=<n>       # blog-wide, 22 total
GET /feeds/<postId>/comments/default?alt=json&max-results=<n>
```

- Comment entry: `id`, `published`, `title`, `content` (plain string, not object in
  observed samples), `author[].name.$t`, `thr$in-reply-to`, `link[]`.
- Blog-wide total: 22 comments. Most posts have `thr$total.$t = "0"`.

### 1.7 Query params

| Param | Verified behavior |
|---|---|
| `alt=json` | JSON feed |
| `alt=json-in-script&callback=cb` | JSONP wrapper (`cb({...})`) |
| `alt=rss` / `alt=atom` | XML variants |
| `max-results` | Clamped to 79 for posts |
| `start-index` | 1-based offset, works |
| `orderby=published` | Default, newest first |
| `orderby=updated` | Works |
| `q` | Title search only |
| `published-min` / `published-max` | ISO 8601, works (`published-min=2026-11-01` → 25 posts) |
| `updated-min` / `updated-max` | ISO 8601, works |
| `redirect=false` | Works, prevents redirect |

## 2. HTML endpoints

### 2.1 HTML search

```
GET /search?q=<term>&max-results=20
```

- **Full-text** (title + body), unlike feed `q`.
- Renders 10–20 `<article class='blog-post hentry index-post post-N'>` blocks.
- Pagination: a `data-load` attribute on `a.load-more`:
  ```
  https://www.kedma.tn/search?q=concours&updated-max=2026-04-10T20:37:00%2B01:00&max-results=20&start=10&by-date=false
  ```
  Follow it verbatim (HTML-entity-decode `&amp;` → `&`).
- Article markup:
  ```html
  <article class='blog-post hentry index-post post-0'>
    <span class='entry-category'>خدمة</span>
    <a class='entry-image-link' href='...'><span class='entry-thumb' data-image='...'></span></a>
    <h2 class='entry-title'><a class='entry-title-link' href='...' rel='bookmark'>TITLE</a></h2>
    <time class='published' datetime='2025-10-01T00:05:00+01:00'>10/01/2025</time>
    <p class='entry-excerpt excerpt'>SNIPPET&#8230;</p>
  </article>
  ```
- Titles/snippets contain numeric entities; decode.

### 2.2 Post page

```
GET https://www.kedma.tn/<yyyy>/<mm>/<slug>.html
```

Structured signals available:

- `<h1 class='entry-title'>` — post title
- `<time class='published' datetime='...'>` — publication time
- `<div class='post-body entry-content' id='post-body'>` — full body
- `<a rel='tag' href='/search/label/...'>` — labels
- JSON-LD `Article` block: `headline`, `datePublished`, `dateModified`, `author`,
  `image`, `keywords`
- `<div class="job" end-date="2026-12-13T23:59:59">` — **registration deadline**
- Comment count link: `<a href='...#comments'>0 تعليقات</a>`

### 2.3 Sitemap

```
GET /sitemap.xml                → sitemapindex with page=1, page=2
GET /sitemap.xml?page=1         → 800 URLs
GET /sitemap.xml?page=2         → 167 URLs
```

- 967 URLs total, no `<lastmod>` in observed output.
- Useful as a fallback URL inventory.

## 3. Domain data embedded in content

### 3.1 Deadline (critical)

The theme's `endjob.js` (https://awaliabdessalem.github.io/awali.github.io/endjob.js):

```js
document.querySelectorAll(".job").forEach(job => {
  const endDate = new Date(job.getAttribute("end-date"));
  const statusElement = job.querySelector(".status");
  // if timeRemaining <= 0 -> red "انتهى أجل التسجيل"
  // else -> green "التسجيل مفتوح" + countdown + "آخر أجل: <date>"
});
```

So the canonical deadline is the `end-date` attribute on `div.job`. It is **not** in the
feed summary and must be read from full content or the post page.

### 3.2 Deadline in titles

264/967 titles contain an explicit deadline phrase. Patterns seen:

- `آخر أجل 13 ديسمبر 2026`
- `آخر أجل : 08 ديسمبر 2026`
- `آخر أجل للتسجيل 15 نوفمبر 2026`
- `آخر أجل 3 ديسمبر 2026`
- French variants may appear (`date limite`, `clôture`).

Tunisian month names: جانفي، فيفري، مارس، أفريل، ماي، جوان، جويلية، أوت، سبتمبر،
أكتوبر، نوفمبر، ديسمبر.
Eastern variants also appear: يناير، فبراير، أبريل، مايو، يونيو، يوليو، أغسطس.

### 3.3 Post taxonomy (observed top labels)

| Label | Posts |
|---|---|
| أخبار التشغيل | 670 |
| Concours | 361 |
| Offres d'emploi | 319 |
| إنتداب | 298 |
| عروض الشغل | 268 |
| recrute | 205 |
| مناظرة خارجيـة | 140 |
| مناظرة خارجية | 138 |
| عروض الشغل الخاصة | 111 |
| Actualités | 97 |
| عروض الشغل بالخارج | 68 |
| Tunisie | 66 |
| انتداب | 65 |
| تونس | 61 |
| ANETI | 53 |
| مناظرات | 52 |
| مناظرة | 51 |
| نتائج مناظرات | 46 |
| مناظرة وطنيّة | 45 |
| الوظيفة العمومية | 44 |
| résultats | 39 |
| defense.tn | 36 |
| تكوين | 31 |
| وزارة الدفاع | 30 |

2,483 total labels — long tail of ministry names, years and typos. Treat as tags, not
a clean taxonomy; map to curated buckets via aliases.

### 3.4 Content volume

- Posts per year: 2019=91, 2020=50, 2021=71, 2022=49, 2023=48, 2024=144, 2025=247,
  2026=267 (as of 2026-11-13).
- A single post body can be 56 KB of HTML (tables, inline styles).
- Images are `blogger.googleusercontent.com` URLs with size suffixes
  (`/s72-c/`, `/s1600/`, `/w72-h72-p-k-no-nu/`). Upscale by replacing the size segment.
- Attachments are direct `.pdf` / `.docx` links inside the body.

## 4. Limits and failure modes

### 4.1 Entry cap = 79

Verified 2026-11-14:

| `max-results` | Entries returned |
|---|---|
| 50 | 50 |
| 79 | 79 |
| 80 | 79 |
| 100 | 79 |
| 150 | 79 |
| 200 | 79 |
| 300 | 79 |
| 500 | 79 |

Do not request more than 79. Paginate with `start-index += 79`.

### 4.2 Payload size

- 79 full posts ≈ 2.66 MB.
- 79 summaries ≈ 302 KB.
- Prefer `summary` for browsing/indexing; fetch `default` only for detail or deadline
  extraction.

### 4.3 Response shapes

- List feed: `feed.entry` may be **absent** when empty.
- Single post: top-level `entry` object.
- Comment content observed as a plain string; posts' content is an object `{$t}`.
- Always defensively parse.

### 4.4 Encoding

- UTF-8, RTL. Titles use numeric entities (`&#1611;`, `&#8230;`, `&#39;`).
- Dates use `+01:00` offsets.
- Arabic labels require URL encoding; some labels contain a trailing invisible
  `U+200C`/space and must be passed exactly as returned by the feed.

## 5. Discovery log

### 2026-11-14 — Session 1

- Identified Blogger blog ID `5010153579380875274`.
- Verified all feed endpoints in §1.
- Measured 967 posts, 9 pages, 22 comments, 2,483 labels.
- Found 79-entry hard cap.
- Found feed `q` is title-only and its total is unreliable.
- Found HTML `/search` is full-text and paginates via `updated-max` + `start`.
- Found `end-date` attribute and the `endjob.js` countdown engine.
- Found 264 title-level deadlines; summaries never contain `end-date`.
- Found single-post feed shape `{entry}`.
- Found sitemap counts (800 + 167).
- Found post-page JSON-LD `Article` and `.post-body` anchors.

### 2026-11-14 — Session 2 (implementation verification)

- Confirmed `q` + label can be combined in one feed request.
- Confirmed parallel summary paging: 13 pages at concurrency 4 builds the full corpus
  in ≈1.9 s cold (was ≈6.2 s sequential).
- Confirmed exact category counts from the corpus: `Concours`=361, matching the
  `max-results=0` label count.
- Confirmed `get_job` by URL: post ID is recoverable from the page's `'postId': '<id>'`
  JS object and from `/feeds/<id>/comments/default`; single-post feed then supplies content.
- Confirmed per-post comment feed returns real comments (`4608152214931055906` → 1).
- Confirmed structured deadline extraction and Arabic formatting:
  `end-date="2026-12-13T23:59:59"` → `13 ديسمبر 2026`.
- Observed that the newest job posts **without a title deadline** generally have no
  `end-date` either (roundups, training courses, news). Enrichment finds 0 for that set,
  which is correct; `unknown` is preferable to guessing.
- Verified status distribution at 2026-11-14: open=13, closing_soon=4, closed=251
  (among posts with title-level deadlines).
- Confirmed HTML search pagination cursor works across pages (`search_full_text` page 2).
- Confirmed `upcoming_deadlines` sorted ascending and restricted to the requested window.

### 2026-11-14 — Session 3 (second audit)

- Cross-checked tool output against raw endpoints: `Concours`=361 matches the label feed;
  total 967; latest post 3775166062292818872.
- Enrichment coverage corrected: selecting deadline-less posts **before** the 60-post cap
  changes `upcoming_deadlines` from 10 checked/0 found to 60 checked/13 found.
- Those 13 structured deadlines all fall outside the 365-day forward window (mostly
  closed posts). All 17 upcoming deadlines in the window came from title dates.
- `list_jobs status=open`: 60 bodies checked, 13 structured deadlines found, 13 open.
- Content cleanup verified on the 5 latest posts: no copyright/footer text leaks.
- Date-only `deadline_before` must be treated as end-of-day Africa/Tunis. UTC-midnight
  parsing excluded same-day deadlines (e.g. 2026-12-13T23:59:59+01:00).
- Raw JSON-RPC audit confirmed 2025-06-18 initialization, 11 tools, clean stdin-close
  exit, and no non-JSON stdout.
- Clean `npm pack` → temp install → `--health`, bin shim, and protocol handshake pass.

### 2026-11-14 — Session 4 (full-site surf)

- `robots.txt` disallows `/search` for crawlers (plus `/share-widget`), allows the rest,
  and declares `https://www.kedma.tn/sitemap.xml`. Deep search stays opt-in and cached.
- Root `rss.xml` and `atom.xml` are full-site feeds (≈1.17 MB each); `feed.xml` is 404.
- `sitemap.xml` and the feed agree exactly: **967 URLs = 967 feed posts**, no gaps.
- `start-index=966` returns the second-to-last post, `967` the last, `968` empty.
- Mobile `?m=1` and `?amp=1` return the same HTML content; `/amp` is 404. No separate API.
- Blogger API v3 (`googleapis.com/blogger/v3`) returns 403 without an API key.
- Full crawl of all 967 post bodies:
  - 186 posts carry `div.job[end-date]`; **0 malformed** values and **0** posts with a
    `job` div but no `end-date`.
  - 173 posts contain PDF/DOC attachments.
  - Average body 10,411 chars; largest 111,583 chars.
  - Structured deadlines appear only from 2024 onward: 2024=17, 2025=50, 2026=119.
  - For every post with both a title date and a structured date, the dates match
    exactly (0 disagreements).
- Top external link hosts: tanitjobs.com (766), keejob.com (302), linkedin.com (168),
  emploi.nat.tn (131), sicad.gov.tn (117), concours.gov.tn (108).
- Static page URLs:
  - `/p/pdf-convertir-une-photo-en-pdf.html`
  - `/p/concours-tunisie.html`
  - `/p/inscriptioneducationtn.html`
  - `/p/blog-page.html`
  - `/p/recherche.html`
  - `/p/sitemap.html`
  - `/p/a-propos.html`
  - `/p/contact.html`
  - `/p/privacy-policy.html`
- Monthly archives (`/2026/11/`) and label pages (`/search/label/Concours`) work as
  HTML but add no machine-readable data beyond the feeds.
