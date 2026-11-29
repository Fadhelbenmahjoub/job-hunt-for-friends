# concourstunisie.com — verified behaviour

Everything below was checked live on **2026-11-24** unless marked otherwise.
Site language: Arabic (Tunisian usage: جانفي / فيفري / أفريل / جوان / جويلية / أوت).
No login, no cookies, no bot check: every request is a plain public GET.

## 1. What the site is

`concourstunisie.com` is a WordPress site publishing Tunisian concours (مناظرات)
and recruitment announcements: ministries, state companies, banks, municipalities,
private-sector posts, and the results of past concours.

- WordPress site title: `عروض الشغل في تونس 2026`
- **4,841 posts**, 796 categories, 18 static pages (verified live 2026-11-24)
- Not the same site as `emploi-tunisie-travail.com`. Both publish concours and
  share a similar SEO title, but the content is different: post id 76048 is a
  November 2026 police-concours notice here and a 2020 .NET job offer there.
  Confirmed 2026-11-24 before creating this server.

## 2. Data source

The site's own WordPress REST API. **Verified working, unauthenticated:**

| Call | Result |
|---|---|
| `GET /wp-json/` | site name, description, namespaces |
| `GET /wp-json/wp/v2/posts?per_page=1` | 200, `X-WP-Total: 4841`, `X-WP-TotalPages` |
| `GET /wp-json/wp/v2/posts/{id}` | 200, full post |
| `GET /wp-json/wp/v2/categories?per_page=1` | 200, `X-WP-Total: 796` |
| `GET /wp-json/wp/v2/tags` | 200 |
| `GET /wp-json/wp/v2/pages` | 200, 18 pages |

Post fields used: `id, date, modified, slug, link, title.rendered,
excerpt.rendered, content.rendered, categories, tags, author, featured_media`.

### Query parameters, verified

| Parameter | Verified behaviour |
|---|---|
| `search` | full-text over title + body. `search=إعلامية` → 190 posts; `search=ANETI` → 192. Different values give different totals, so it is a real filter. |
| `categories` | comma-separated IDs |
| `after` / `before` | ISO datetimes |
| `order` / `orderby` | `desc`/`date` is the default used here |
| `slug`, `include`, `_fields`, `_embed` | standard |
| `per_page` | max 100 |

### Pagination

Read from the response headers, not the body: `X-WP-Total` (total posts) and
`X-WP-TotalPages`. Both confirmed present.

## 3. Traps found here

1. **The site runs its own MCP server, and it is closed.**
   `/wp-json/` advertises an `mcp` namespace with
   `POST /wp-json/mcp/mcp-adapter-default-server`. An `initialize` call returns
   **401 `rest_forbidden`**, as does `tools/list`, and
   `/wp-json/wp-abilities/v1/abilities` is 401 too. That endpoint is not usable
   without an account on the site. This server therefore talks to the public
   `wp/v2` REST API instead.
2. **796 categories, and most are noise.** They are year buckets (`2022`,
   `2023`, `2024`), old `concours tunisie 2021`-style archives, and hundreds of
   one-off buckets named after a single concours. Only a handful group anything:
   `مناظرات الوظيفة العمومية` (966), `مناظرات القطاع الخاص` (729), `5edma`
   (2603), `عروض الشغل بالخارج` (460), `المناظرات المفتوحة` (259),
   `نتائج المناظرات` (190), `أخبار قطاع التشغيل` (281), `atct` (458),
   `aneti` (447). Category slugs for Arabic names are percent-encoded
   (`%d9%85%d9%86...`), so match on the **name**, not the slug.
3. **Deadlines are usually in the body, not the title.** Only 37 of the last 100
   posts carry `آخر أجل`/`أخر أجل` in the title. The rest state it inside the
   text, and some only inside a linked PDF. The server therefore always fetches
   the post body when listing, and still labels the extracted deadline as
   heuristic.
4. **Arabic spelling varies.** The same category appears as `المناظرات المفتوحة`
   and `المناظرات المفتوحه`, and `إعلامية` is typed with and without hamza.
   `normalizeForSearch` folds `\p{M}` marks, `ى→ي` and `ة→ه` before comparing.
5. **Arabic-Indic digits** (`٢٥`) appear in some bodies; the deadline parser
   normalises them to ASCII before matching.
6. **Government registration links are the payload.** Posts link out to
   `concours.gov.tn`, `concours.tuntrust.tn`, `concours.ins.cga.gov.tn`,
   `concours.ins.tn`, ministry sites and bank portals, plus PDF notices on the
   employer's own domain. `get_job` returns these as `apply_links` and
   `attachments`.

## 4. What this server exposes

Read-only. No write tool exists and none can: the site has no application form
of its own — applying happens on the ministry/employer portal the post links to,
which is the hub's `external_apply` job.

| Tool | Reads |
|---|---|
| `get_site_info` | title, description, totals, namespaces |
| `get_api_info` | endpoint map + limits |
| `list_jobs`, `latest_jobs` | cards: title, categories, deadline, status, days left |
| `search_jobs`, `search_full_text` | same cards, filtered by `search` |
| `get_job` | full text, deadline, `apply_links`, `attachments`, images |
| `upcoming_deadlines` | posts whose deadline falls in the next N days |
| `list_categories`, `list_tags`, `resolve_category` | taxonomy |
| `list_pages`, `get_page` | the 18 static/legal pages |

## 5. Verified live 2026-11-24

- `get_site_info` → 4,841 posts, 796 categories
- `search_jobs { query: "إعلامية" }` → `total: 190`
- `upcoming_deadlines { days: 45 }` → 13 found, correctly sorted
  (e.g. `مناظرة المركز الوطني للإعلامية CNI 2026` → 2026-11-30)
- `get_job` on a real post → content, categories, links
- `unit.mjs` and `smoke.mjs` both pass against the live site

## 6. Not verified

- Whether every deadline lands in a form the parser understands. Some posts put
  the date only in an attached PDF; those come back `status: "unknown"`.
- Nothing here has ever been used to submit anything, because the site has no
  submission of its own.
