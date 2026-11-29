# Maintenance and Re-Discovery Guide

Kedma.TN is a Blogger site with a custom theme. The feeds are stable, but the theme,
markup and taxonomy can change. Run the probe before every release and after any parse
error report.

## 1. Run the probe

```bash
npm run build
npm run probe
```

Exit codes:

- `0` — all expected behaviors match.
- `2` — drift detected; read `drift_warnings`.

The probe verifies:

| Check | Expectation |
|---|---|
| Summary feed | total posts, labels count, latest post |
| Feed cap | 79 entries even when `max-results=200` |
| Single post | `{entry}` object, full content, `end-date` present |
| Pages feed | 9 pages |
| Comments feed | total counter |
| HTML search | 20-ish articles, `data-load` cursor, excerpts |
| Sitemap | 2 child sitemaps |

## 2. What to update after a discovery

1. Append a dated entry to `docs/01-discoveries.md` §5.
2. Update the affected section in `docs/01-discoveries.md`.
3. If a rule changed, edit `docs/02-rules.md` and explain why.
4. If an endpoint changed, edit `docs/03-api-reference.md`.
5. If a tool contract changed, edit `docs/04-tools.md` and `README.md`.
6. Add a `docs/05-changelog.md` entry.
7. Update code constants in `src/config.ts` and re-run all tests.

## 3. Known drift risks

| Risk | Signal | Where to fix |
|---|---|---|
| Feed cap changes | probe `feed_cap` ≠ 79 | `LIMITS.feedPageSize`, docs R1 |
| Deadline markup changes | `end-date` missing | `extractDeadlineFromHtml`, docs §3.1 |
| Search page markup changes | `data-load` missing | `parseSearchHtml`, `extractNextCursor` |
| Month spellings change | new deadline parse failures | `ARABIC_MONTHS` / `FRENCH_MONTHS` |
| Label taxonomy grows | category counts shift | `CATEGORIES`, aliases |
| Blog ID changes | feed URLs 404 | `SITE.blogId` |
| Domain changes | redirects/404s | `SITE.origin` |

## 4. Manual spot checks

```bash
# total + latest
curl -s "https://www.kedma.tn/feeds/posts/summary?alt=json&max-results=1" | jq '.feed["openSearch$totalResults"], .feed.entry[0].title'

# label count
curl -s "https://www.kedma.tn/feeds/posts/summary/-/Concours?alt=json&max-results=0" | jq '.feed["openSearch$totalResults"]'

# structured deadline
curl -s "https://www.kedma.tn/feeds/posts/default/<POST_ID>?alt=json" | jq -r '.entry.content.$t' | grep -o 'end-date="[^"]*"'

# full-text search
curl -s "https://www.kedma.tn/search?q=395&max-results=20" | grep -o "data-load='[^']*'" | head -1
```

## 5. Test suite

```bash
npm test              # build + unit + MCP e2e
npm run test:extended # corpus, deadlines, pagination, comments
npm run test:audit    # all tools, edge cases, envelopes, concurrency
npm run test:protocol # raw JSON-RPC compliance and stdout purity
npm run verify        # build + typecheck + every suite + live probe
npm run smoke         # live feed sanity
```

If a test fails:

- `test/unit.mjs` — parser/domain regression, no network.
- `test/e2e.mjs` — MCP protocol and tool envelopes.
- `test/extended.mjs` — heavy paths and corpus behavior.
- `test/audit.mjs` — complete tool matrix and output invariants.
- `test/protocol.mjs` — raw newline-delimited JSON-RPC, unknown methods, clean exit.

## 6. Cache behavior during debugging

TTLs live in `src/config.ts`:

- feed 5 min
- single post 15 min
- corpus 20 min
- HTML search 2 min
- pages 1 h
- blog info 10 min

If you need fresh data immediately, restart the server or shorten the TTL temporarily.
