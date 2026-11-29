# Tunisie Travail — verified behaviour

Everything below was verified live on **2026-11-25** unless marked otherwise.

## 1. What the site is

`www.tunisietravail.net` is a Tunisian job portal publishing offres d'emploi,
public-sector concours, immigration/overseas employment and recruitment news.
It is a **WordPress** site with an open REST API. It is a **different site** from
`emploi-tunisie-travail.com` (which the `emploi-tunisie` server covers).

## 2. Data source (verified)

| Call | Result |
|---|---|
| `GET /wp-json/` | 200, name "Tunisie Travail : Offres d'emploi, Concours, immigration et emploi à l'étranger", namespaces include `wp/v2`, `custom/v1` |
| `GET /wp-json/wp/v2/posts?per_page=1` | 200, `X-WP-Total: 13718` |
| `GET /wp-json/wp/v2/categories?per_page=100` | 200, `X-WP-Total: 132` (2 pages) |
| `GET /wp-json/wp/v2/posts?search=concours&per_page=3` | 200, `X-WP-Total: 120` — real filter |
| `GET /wp-json/wp/v2/posts/{id}` | 200, full post |

Category IDs that matter (from `categories`):
- `2` — `concours-fonction-publiques` (95 posts)
- `1` — `offres-d-emploi-et-recrutement` (12,850 posts)
- `1010900` — `immigration-emploi-a-l-etranger` (85)
- `5068` — `offres-variees` (195)
- `3` — `emploi-centre-d-appel` (654)
- `1362901` — `offres-des-secteurs-leaders` (27)

Post fields used: `id, date, modified, slug, link, title.rendered,
excerpt.rendered, content.rendered, categories, tags, author, featured_media`.
Pagination comes from `X-WP-Total` / `X-WP-TotalPages` headers.

## 3. Traps

- Titles use HTML entities (`&#8211;`, `&rsquo;`) — decoded by the shared HTML
  helpers. Bodies mix French and Arabic and often carry the deadline only in the
  body; listing always fetches content. Deadlines remain heuristic — verify on
  the official notice.
- `search` is a real full-text filter (totals differ from the unfiltered count).
- No login, no bot check: every request is a plain public GET.
- Same concours appears across our other concours servers — check the hub's
  `find_application` before treating a posting as a new application.

## 4. Tools

Same tool set as `emploi-tunisie`: `get_site_info`, `get_api_info`, `list_jobs`,
`latest_jobs`, `search_jobs`, `search_full_text`, `get_job`, `upcoming_deadlines`,
`list_categories`, `resolve_category`, `list_tags`, `list_pages`, `get_page`.
All read-only; no application form exists here (posts link to official portals).
