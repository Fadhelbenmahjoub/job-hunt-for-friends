# Kedma.TN MCP — Engineering Rules

Non-negotiable rules derived from live API behavior. If a rule conflicts with a new
observation, update `docs/01-discoveries.md` first, then change the rule here.

## R1 — Respect the 79-entry feed cap

- Never request `max-results > 79` for post feeds. Blogger silently truncates.
- Page with `start-index = 1, 80, 159, ...` (or `+= pageSize`, pageSize <= 79).
- Stop when `feed.entry` is absent, empty, or shorter than requested page size.

## R2 — Use the right search surface

- `q` on feeds = **title-only** search. Use for fast title matching.
- Body/full-text search = scrape `https://www.kedma.tn/search?q=...`.
- Never trust `openSearch$totalResults` for `q` queries.
- Follow the `data-load` cursor verbatim for HTML search pagination; decode `&amp;`.
- Cap deep search pages (default max 5 pages) to avoid unbounded scraping.

## R3 — Prefer summaries for breadth, full posts for depth

- Browsing, indexing, category counts: `posts/summary` (≈3.8 KB/entry).
- Full body, deadlines, attachments: `posts/default/<postId>` for a single post.
- Never fetch 79 full posts unless explicitly required; 2.66 MB per page.

## R4 — Deadline truth hierarchy

1. `div.job[end-date]` in the post body (canonical, used by the site's countdown).
2. Title phrase `آخر أجل ...` parsed with the Tunisian month table.
3. `null` — status `unknown`. Do not guess.

Status thresholds:

- `closed`: `deadline < now`
- `closing_soon`: `0 <= deadline - now <= 7 days`
- `open`: `deadline - now > 7 days`
- `unknown`: no deadline

All comparisons use the current clock at call time, Africa/Tunis (+01:00, no DST).

User date-only inputs are also interpreted in Africa/Tunis: `posted_since` means
00:00:00+01:00 and `deadline_before` means 23:59:59+01:00. Time-only inputs without an
offset are assigned +01:00 rather than the server's local timezone.

## R5 — Normalize text for LLM consumption

- Decode HTML entities (`&amp;`, `&#1611;`, `&nbsp;`, `&#8230;`, `&quot;`).
- Strip `<script>`, `<style>`, `<noscript>`, ads and the trailing
  `.blogger-post-footer` copyright block.
- Convert block tags to newlines; collapse >2 blank lines.
- Preserve Arabic and French; do not transliterate.
- Return absolute URLs only (resolve relative `/search/label/...` etc. against
  `https://www.kedma.tn`).

## R6 — Cache and dedupe

| Data | TTL |
|---|---|
| Post list / label feed | 5 min |
| Single post | 15 min |
| Full-corpus summary index | 20 min |
| Label count probe (`fetchLabelCount`) | 6 h |
| HTML search page | 2 min |
| Static pages | 1 h |
| Blog info | 10 min |

- Max 300 cached keys, LRU eviction.
- Deduplicate concurrent identical requests (in-flight map).
- Never cache errors.

## R7 — Network discipline

- Timeout: 15 s per request.
- Retries: 3 attempts, exponential backoff (300 ms, 900 ms, 1.8 s) + jitter, only on
  network errors, 429 and 5xx.
- Honor `Retry-After` when present, capped at 10 s.
- Global concurrency cap: 4. Minimum gap between requests: 100 ms.
- User-Agent: `kedma-tn-mcp/<version> (+https://www.kedma.tn)`.
- Send `Accept-Language: ar,fr;q=0.9,en;q=0.8`.
- `robots.txt` disallows `/search` for crawlers. Deep search is therefore opt-in only
  (`deep=true` or `search_full_text`), cached 2 min, and capped at 5–10 pages.

## R8 — Read-only and safe

- The MCP must never POST, publish, comment, or modify the blog.
- Do not follow external links automatically; only collect them.
- Do not fetch images or PDFs; return their URLs.
- No credentials required. Do not log or store cookies, tokens or personal data.

## R9 — Error contract

- Tool failures return `isError: true` with a short human-readable reason.
- Never throw raw stack traces to the client.
- Distinguish: `UPSTREAM_UNAVAILABLE`, `NOT_FOUND`, `INVALID_INPUT`,
  `PARSE_FAILED`, `RATE_LIMITED`.
- On partial results (e.g. page 3 fails), return what succeeded plus a warning field.

## R10 — Stable output schema

List and search tools return a stable envelope:

```json
{
  "ok": true,
  "count": 10,
  "total_known": 967,
  "page": 1,
  "next_page": 2,
  "results": [ ... ],
  "warnings": []
}
```

Detail tools return `{ "ok": true, "job": {...} }`, `{ "ok": true, "page": {...} }`
or `{ "ok": true, "comments": [...] }`.

- Dates are ISO 8601 with offset.
- `deadline` is `null` or `{ "iso": "...", "source": "structured|title" }`.
- `status` is one of `open|closing_soon|closed|unknown`.
- Include the canonical `url` on every post.
- `id` is the numeric Blogger post ID when known.

## R11 — Arabic / French input

- Accept queries in Arabic or French without translation.
- Normalize Arabic for matching only (strip tatweel, unify alef forms, remove
  diacritics); return original text untouched.
- Category aliases are case-insensitive and accent-insensitive.

## R12 — Documentation discipline

- New endpoint, parameter, limit or shape change → append to
  `docs/01-discoveries.md` §5 and update the affected section.
- Tool signature change → update `docs/04-tools.md` and `README.md`.
- Every release → append to `docs/05-changelog.md`.
- Docs are part of the deliverable; they must match shipped code.
