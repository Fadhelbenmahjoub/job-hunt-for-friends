# Kedma.TN MCP — Plan

Status: v1 implemented and verified
Last updated: 2026-11-14 (Africa/Tunis)

## 1. Objective

Build a production-grade MCP server that exposes Kedma.TN (كدما.تونس) — a Tunisian
public-sector concours (مناظرات) and private-sector job board — to LLM agents.

The MCP must let an agent:

1. Search job posts and public-sector competitions by keyword, category and status.
2. Read a full announcement (requirements, dates, documents, application links).
3. Find posts whose registration deadline is near or already passed.
4. Browse the site taxonomy (Concours, Offres d'emploi, stage, results, abroad...).
5. Read comments and static pages (FAQ, guides).

## 2. What Kedma.TN actually is

A **Blogger blog** with a custom domain and a heavily customized theme.

- Blog ID: `5010153579380875274`
- Public site: https://www.kedma.tn/
- Platform: Blogger (Google), RTL Arabic/French
- Posts: **967** (verified 2026-11-14)
- Static pages: **9**
- Labels in feed metadata: **2,483** (noisy, user-generated)
- Comments: **22** total across the blog
- Sitemap: 2 files, 800 + 167 = 967 URLs

There is **no private REST API, no app backend, no database endpoint**. All data is
served by Blogger's public GData/Atom feeds plus the generated HTML pages. The MCP is a
typed, cached, domain-aware adapter over those public surfaces.

## 3. Verified API surfaces

| Surface | Endpoint | Purpose | Status |
|---|---|---|---|
| Post list (full) | `/feeds/posts/default?alt=json` | Full HTML content | verified |
| Post list (summary) | `/feeds/posts/summary?alt=json` | Cheap index (title, labels, thumb, summary, comment count) | verified |
| Label feed | `/feeds/posts/{default\|summary}/-/<label>?alt=json` | Filter by category | verified |
| Title search | `/feeds/posts/default?alt=json&q=<term>` | Title-only search | verified |
| Single post | `/feeds/posts/default/<postId>?alt=json` | Returns `{entry}` (not `feed.entry[]`) | verified |
| Pages | `/feeds/pages/default?alt=json` | 9 static pages, full HTML | verified |
| Comments (post) | `/feeds/<postId>/comments/default?alt=json` | Per-post comments | verified |
| Comments (blog) | `/feeds/comments/default?alt=json` | Latest comments | verified |
| HTML search | `/search?q=<term>&max-results=20` | Full-text search (title + body) | verified |
| Search pagination | `.../search?q=<term>&updated-max=<iso>&max-results=20&start=N&by-date=false` | Follow `data-load` URL | verified |
| Sitemap | `/sitemap.xml` → `?page=1`, `?page=2` | All post URLs | verified |
| JSONP | `?alt=json-in-script&callback=cb` | Browser-only variant | verified |

## 4. Hard constraints discovered

1. **79 entries per feed request maximum.** `max-results=100/150/500` all return 79.
   Page with `start-index` in steps of <=79.
2. **Feed `q` is title-only.** Body-only terms return nothing. Use HTML `/search` for
   full-text.
3. **Feed search totals are unreliable.** `openSearch$totalResults` for `q` queries
   returned `1` even when 50 matching entries were returned. Never trust it; paginate
   until an empty page.
4. **Single-post feed shape differs.** Top-level `entry`, not `feed.entry[]`.
5. **Deadlines are structured in post HTML**, not in summaries:
   `<div class="job" end-date="2026-12-13T23:59:59">`. The theme's `endjob.js` computes
   a countdown/status client-side from this attribute.
6. **Only 264/967 post titles contain an explicit deadline phrase** (`آخر أجل ...`).
   Structured `end-date` must be read from the post body when available.
7. **Arabic content is HTML-escaped and RTL**; summaries and titles contain numeric
   entities (`&#1611;`, `&#8230;`). Decode before returning to the LLM.
8. **Label taxonomy is noisy** (2,483 labels, duplicates with trailing spaces and
   Arabic variants). Use curated alias groups + exact label pass-through.
9. **No auth required.** Public feeds only. Optional Blogger API v3 key is unused in v1.

## 5. Architecture

```
src/
  index.ts               MCP bootstrap (stdio)
  config.ts              constants, TTLs, aliases
  client/
    http.ts              fetch + timeout + retry + rate limit
    feed.ts              Blogger feed builder/parser, single post, comments, pages
    search.ts            HTML search scraper + cursor pagination
    sitemap.ts           sitemap index
    indexer.ts           full-corpus summary index (cached)
  domain/
    normalize.ts         post -> normalized JobCard/JobDetail
    deadline.ts          end-date + Arabic/French title date extraction
    taxonomy.ts          curated categories, type classification
    text.ts              entity decode, HTML->text, URL absolutization
    dates.ts             date formatting/status math
  tools/
    search.ts            search_jobs, search_full_text
    jobs.ts              list_jobs, get_job, latest_jobs
    deadlines.ts         upcoming_deadlines
    taxonomy.ts          list_categories
    content.ts           get_comments
    meta.ts              get_blog_info, list_pages, get_page
  util/
    cache.ts             TTL + LRU + in-flight dedupe
    concurrency.ts       bounded parallel map
    errors.ts            typed errors
scripts/
  probe.mjs              live API drift detector
docs/
  00-plan.md  01-discoveries.md  02-rules.md
  03-api-reference.md  04-tools.md  05-changelog.md
  06-maintenance.md
```

## 6. Tool surface (v1)

See `docs/04-tools.md` for full schemas.

- `search_jobs` — keyword + category + status + date filters
- `list_jobs` — browse by category, newest/oldest/deadline
- `get_job` — full detail by URL or post ID
- `latest_jobs` — newest N (optionally by category)
- `upcoming_deadlines` — deadlines within N days, sorted
- `list_categories` — curated taxonomy with counts
- `search_full_text` — body search via HTML /search
- `get_comments` — per-post comments
- `get_blog_info` — totals, latest update, platform metadata
- `list_pages` / `get_page` — static pages (FAQ, guides)

## 7. Non-goals (v1)

- Writing/publishing to the blog (no auth, read-only).
- Scraping images or proxying media.
- Google Custom Search / AdSense / analytics endpoints.
- Real-time push; polling is caller-driven with cache TTLs.

## 8. Milestones

- [x] M1 — API discovery and constraint mapping
- [x] M2 — Plan/rules/API docs
- [x] M3 — Project scaffold + SDK install
- [x] M4 — Feed client + cache/retry
- [x] M5 — Domain extraction (deadlines, text, type)
- [x] M6 — MCP tools registered
- [x] M7 — End-to-end stdio smoke test
- [x] M8 — README + final doc sync

## 9. Verification results (2026-11-14)

| Check | Result |
|---|---|
| `npm run build` | pass, 0 TypeScript errors |
| `npm run test:unit` | 44/44 parser and domain checks pass |
| `npm run test:e2e` | 18/18 MCP stdio checks pass |
| `npm run test:extended` | 13/13 corpus/pagination/deadline checks pass |
| `npm run test:audit` | 61/61 tool, edge-case and concurrency checks pass |
| `npm run test:protocol` | 12/12 raw JSON-RPC checks pass |
| Clean npm pack + install | health and protocol pass from installed package |
| `dist/index.js --health` | live feed, 967 posts, correct URLs |
| `npm run probe` | 0 drift warnings (967 posts, cap 79, 9 pages, 22 comments) |
| Cold corpus index | ≈1.9 s (13 pages, concurrency 4) |
| `get_job` by URL | resolves post ID, returns structured deadline `13 ديسمبر 2026` |
| Status distribution | open=13, closing_soon=4, closed=251 |

## 10. Acceptance criteria

1. `npm run build` passes with zero TypeScript errors.
2. Server starts over stdio and answers `initialize`, `tools/list`, `tools/call`.
3. `search_jobs` returns real, current posts with correct URLs.
4. `get_job` returns full text and a computed deadline/status.
5. `upcoming_deadlines` returns only future deadlines, sorted ascending.
6. `list_categories` returns counts computed from the live corpus.
7. All docs updated with verified findings and no stale assumptions.
