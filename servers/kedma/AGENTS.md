# AGENTS.md — Kedma.TN MCP

## Read first

1. `docs/00-plan.md` — objective, architecture, status.
2. `docs/01-discoveries.md` — verified API behavior and limits.
3. `docs/02-rules.md` — non-negotiable engineering rules.
4. `docs/04-tools.md` — tool contracts.

## Golden rules

- **79 entries max per feed request.** Paginate with `start-index`.
- **Feed `q` is title-only.** Use `/search?q=` scraping for body text.
- **Never trust `openSearch$totalResults` for `q` queries.**
- **Deadlines:** `div.job[end-date]` first, then title phrase, else `unknown`.
- **Read-only.** Never POST, comment, or modify Kedma.TN.
- Keep output JSON stable and documented.

## Update protocol (required on every new discovery)

1. Append a dated entry to `docs/01-discoveries.md` §5.
2. Update the affected table/section in the same file.
3. If behavior changed, update `docs/02-rules.md`.
4. If an endpoint changed, update `docs/03-api-reference.md`.
5. If a tool changed, update `docs/04-tools.md` and `README.md`.
6. Add a `docs/05-changelog.md` entry.
7. Update constants in `src/config.ts`.
8. Run `npm run verify`.

## Verify

```bash
npm run build
npm run verify   # typecheck + unit/e2e/extended/audit/protocol + live probe
```

`npm run probe` alone exits `2` when live behavior drifts from the documented baseline.

## Workspace rules

This server is one part of the job-hunt workspace. Receipts, tracker, credentials and
all other shared rules are defined once in `C:\Projects\job-hunt\AGENTS.md`.

## Layout

- `src/client/` — HTTP, feeds, HTML search.
- `src/domain/` — deadlines, taxonomy, normalization, enrichment.
- `src/tools/` — MCP tool registration.
- `src/util/` — cache, concurrency, errors.
- `docs/` — living documentation.
- `scripts/probe.mjs` — live drift detector.
- `test/` — unit, smoke, e2e, extended.
