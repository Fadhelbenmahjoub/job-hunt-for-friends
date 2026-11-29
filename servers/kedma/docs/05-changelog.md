# Changelog

All notable changes to the Kedma.TN MCP and to the API knowledge base.

## 2026-11-15 - Workspace tooling

### Fixed
- `scripts/scan-jobs.mjs` now reads Kedma's `results` array; Kedma sweeps previously reported
  `scanned: 0` because only `cards`/`jobs` were read.
- TunisieJob `get_profile`/`update_profile` append a `?t=<epoch-ms>` cache-buster: the site serves
  `/profile/candidate/` from a short-lived cache, so a successful save used to look like
  `changed: []`.

### Added
- `kilo.json`: `tunisiejob` and `emploitunisie` entries (the latter points at the browser-driven
  `emploitunisie-mcp`, distinct from the older read-only `emploi-tunisie-mcp`).
- TunisieJob profile completed to 100% with TOEIC 700 and dated experience entries; the generated
  CV was downloaded and text-checked.

## 2026-11-14 - v1.0.0

### Added
- TypeScript MCP server over stdio with 11 read-only tools:
  `search_jobs`, `list_jobs`, `latest_jobs`, `get_job`, `upcoming_deadlines`,
  `list_categories`, `search_full_text`, `get_comments`, `get_blog_info`,
  `list_pages`, `get_page`.
- Blogger feed client with:
  - 79-entry pagination and `start-index` handling
  - summary/full modes, label filters, `q` title search, date ranges
  - single-post feeds, pages feed, per-post comments feed
  - TTL + LRU cache and in-flight request deduplication
  - retries with exponential backoff, 15 s timeout, 4-way concurrency, 100 ms spacing
- HTML search scraper with `data-load` cursor pagination.
- Domain layer:
  - structured `div.job[end-date]` extraction
  - Arabic/French title deadline parsing (Tunisian and Eastern month names)
  - open/closing_soon/closed/unknown status and days remaining
  - job type classification, position-count extraction
  - HTML-to-text cleanup, entity decoding, RTL-safe output
  - attachments (PDF/Office) and application-link extraction
- Full-corpus summary index (967 posts) built in parallel and cached.
- Deadline enrichment for posts without title dates.
- English README, Kilo and Claude Desktop config examples.
- `posted_before` date filter on `list_jobs` and `search_jobs` for month/range browsing.
- `content_chars` and `content_truncated` on `get_job` and `get_page`.
- Unit (44 checks), smoke, e2e (18 checks), extended (13 checks), audit (61 checks)
  and raw protocol (12 checks) test suites.
- `npm run verify` runs the entire verification stack.
- `npm run probe` live drift detector and `docs/06-maintenance.md` re-discovery guide.

### Fixed
- `latest_jobs` now returns the same `page`/`next_page` list envelope as other list tools.
- Position-count extraction no longer mistakes a year (e.g. "انتداب 2026") for headcount.
- Internal comment-to-post ID mapping corrected for Blogger comment feed URLs.
- HTTP 429 responses now map to the `RATE_LIMITED` error code.
- `get_page` URL matching now ignores protocol, `www` and trailing slashes.
- Enrichment now selects posts **without** deadlines before applying the 60-post cap, so
  status/deadline filters check the intended coverage (verified: 60 checked, 13 found).
- Date-only `deadline_before` now means end-of-day in Africa/Tunis; time-only inputs get
  `+01:00`. Previously a same-day deadline could be excluded by a UTC-midnight comparison.

### Verified by full-site surf (2026-11-14)
- Sitemap and feed match exactly: 967 URLs = 967 posts.
- Full crawl of 967 bodies: 186 structured deadlines, 0 malformed, 0 title/structured
  disagreements, 173 posts with PDF/DOC attachments.
- Largest post body 111,583 chars; average 10,411.
- `get_job` and `get_page` now expose `content_chars` and `content_truncated` so callers
  can detect truncation and re-request with a larger `max_content_chars`.

### Verified
- All tests pass on Node 26 / Windows.
- Live health check returns 967 posts and current announcements.
- Cold corpus index ≈1.9 s; warm calls are effectively instant.

## 2026-11-14 — Discovery baseline

### Added
- Full API discovery for kedma.tn (Blogger blog `5010153579380875274`).
- Verified feeds: posts (default/summary), labels, single post, pages, comments,
  JSONP, RSS/Atom.
- Verified HTML search (`/search?q=`) with `updated-max` cursor pagination.
- Verified sitemap inventory (967 URLs across 2 pages).
- Documented `div.job[end-date]` deadline markup and `endjob.js` status engine.
- Documented 79-entry feed cap, title-only `q`, unreliable search totals.
- Initial `docs/00-plan.md`, `docs/01-discoveries.md`, `docs/02-rules.md`,
  `docs/03-api-reference.md`, `docs/04-tools.md`.

### Notes
- 967 posts, 9 static pages, 22 comments, 2,483 labels.
- Top categories: أخبار التشغيل (670), Concours (361), Offres d'emploi (319).
- 264/967 titles contain an explicit deadline.
