# Kedma.TN MCP — Tool Specification (v1)

All tools are read-only. Output is JSON. Dates are ISO 8601 with offset.

Common job card:

```json
{
  "id": "3775166062292818872",
  "title": "مناظرات الديوان الوطني التونسي للسياحة : انتداب 42 عوناً ...",
  "url": "https://www.kedma.tn/2026/11/concours-ontt-2026.html",
  "published": "2026-11-13T11:30:00.000+01:00",
  "updated": "2026-11-13T13:10:26.910+01:00",
  "categories": ["Concours", "ONTT Concours", "أخبار التشغيل"],
  "type": "concours",
  "summary": "…",
  "thumbnail": "https://blogger.googleusercontent.com/.../s320/...",
  "comments": 0,
  "deadline": { "iso": "2026-12-13T23:59:59+01:00", "source": "structured" },
  "deadline_label": "13 ديسمبر 2026",
  "status": "open",
  "days_remaining": 29,
  "positions": 42
}
```

`type`: `concours | emploi | stage | results | news | abroad | other`

---

## 1. `search_jobs`

Search posts by keyword, category and status.

| Param | Type | Default | Notes |
|---|---|---|---|
| `query` | string | — | Arabic/French keywords. Title search by default. |
| `category` | string | — | Label or alias (`concours`, `emploi`, `stage`, `results`, `abroad`, `news`). |
| `status` | enum | `any` | `any｜open｜closing_soon｜closed｜unknown` |
| `posted_since` | ISO date | — | Inclusive. |
| `posted_before` | ISO date | — | Inclusive. |
| `deadline_before` | ISO date | — | Inclusive. |
| `limit` | int 1–50 | 10 | |
| `page` | int >=1 | 1 | Multiplies into feed `start-index`. |
| `order` | enum | `newest` | `newest｜oldest｜deadline` |
| `deep` | bool | false | Use HTML full-text search (slower, body matches). |

Behavior:

- `deep=false` + `query` → feed `q` (title only).
- `deep=true` → `/search?q=` scraping, then filter.
- `category` → label feed.
- `status`/`deadline` filters use title dates when present and can enrich recent job
  posts by reading their structured `end-date` (see `warnings` and enrichment counters).
  `get_job` is the accurate path for a single post.
- Returns `{ok, count, total_known, results, next_page, warnings}`.

## 2. `list_jobs`

Browse without a keyword.

| Param | Type | Default |
|---|---|---|
| `category` | string | — |
| `status` | enum | `any` |
| `order` | enum | `newest` |
| `limit` | int 1–50 | 10 |
| `page` | int >=1 | 1 |
| `posted_since` | ISO date | — |
| `posted_before` | ISO date | — |
| `deadline_before` | ISO date | — |

## 3. `get_job`

Full announcement.

| Param | Type | Notes |
|---|---|---|
| `url` | string | Canonical post URL. |
| `id` | string | Blogger post ID. |
| `include_html` | bool | Default false. |
| `max_content_chars` | int | Default 12000, max 30000. |

Provide `url` or `id`. `id` uses the single-post feed (fast, full content). `url` fetches
the post page to resolve the Blogger post ID, then loads the full post feed.

Returns:

```json
{
  "ok": true,
  "job": {
    "...": "card fields",
    "content_text": "...",
    "content_chars": 10411,
    "content_truncated": false,
    "content_html": "... (optional)",
    "images": ["..."],
    "attachments": [{ "url": "...", "label": "..." }],
    "apply_links": [{ "url": "...", "label": "..." }],
    "author": "Admin",
    "comment_count": 0
  }
}
```

`content_chars` is the full text length before truncation; `content_truncated` is true
when `max_content_chars` cut it.

## 4. `latest_jobs`

| Param | Type | Default |
|---|---|---|
| `category` | string | — |
| `limit` | int 1–50 | 10 |

Equivalent to `list_jobs` with `order=newest` but cheaper (single feed page).

## 5. `upcoming_deadlines`

| Param | Type | Default | Notes |
|---|---|---|---|
| `days` | int 1–365 | 30 | Window from now. |
| `category` | string | — | |
| `limit` | int 1–50 | 20 | |
| `include_expired` | bool | false | Also include deadlines that passed within the last 30 days. |
| `deep` | bool | true | Fetch post bodies to read structured `end-date` attributes (slower, cached). |

Returns cards sorted ascending by deadline, plus `checked_posts`, `with_deadline`,
`unknown_deadline` counters.

## 6. `list_categories`

| Param | Type | Default | Notes |
|---|---|---|---|
| `include_counts` | bool | true | Exact counts via `max-results=0` label feeds. |
| `limit` | int 1–200 | 60 | |
| `min_count` | int | 1 | |

Returns curated groups + top labels with counts and aliases.

## 7. `search_full_text`

| Param | Type | Default | Notes |
|---|---|---|---|
| `query` | string | required | Body search via HTML `/search`. |
| `limit` | int 1–50 | 10 | |
| `page` | int >=1 | 1 | Follows `data-load` cursor. |
| `max_pages` | int 1–10 | 3 | Safety cap. |

Returns cards + `next_cursor` when available.

## 8. `get_comments`

| Param | Type | Default |
|---|---|---|
| `post_id` | string | — |
| `url` | string | — |
| `limit` | int 1–50 | 20 |

Provide `post_id` or `url` (ID extracted from the page). Returns comment list with
author, published, text and permalink.

## 9. `get_blog_info`

No params. Returns total posts, pages, labels, comments, latest post, oldest post,
platform and cache stats.

## 10. `list_pages`

No params. Returns the 9 static pages (title, URL, updated).

## 11. `get_page`

| Param | Type | Notes |
|---|---|---|
| `url` | string | Page URL. |
| `title` | string | Fuzzy match against page titles. |
| `include_html` | bool | Default false. |

Returns the page content as text.

```json
{
  "ok": true,
  "page": {
    "title": "…",
    "url": "https://www.kedma.tn/p/…",
    "updated": "…",
    "content_text": "…",
    "content_chars": 3010,
    "content_truncated": false
  }
}
```

---

## Error envelope

```json
{
  "ok": false,
  "error": { "code": "UPSTREAM_UNAVAILABLE", "message": "Kedma.TN did not respond" }
}
```

Codes: `INVALID_INPUT`, `NOT_FOUND`, `UPSTREAM_UNAVAILABLE`, `PARSE_FAILED`,
`RATE_LIMITED`.

## Rate / caching notes for callers

- `search_jobs` with `deep=false`: 1 feed request, cached 5 min.
- `search_full_text`: 1–3 HTML requests, cached 2 min.
- `upcoming_deadlines` with `deep=true` (default): up to 60 full-post requests on first
  call (cached 15 min each). Set `deep=false` for a fast title-only pass.
- `list_categories` with counts: builds the full summary corpus once (13 requests,
  cached 20 min). Cold latency ≈2 s; warm ≈instant.
