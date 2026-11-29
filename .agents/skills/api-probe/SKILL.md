---
name: api-probe
description: Find and prove a site's own JSON endpoint before writing or fixing a scraper, then decide whether to wrap it in a server.
---

## When to use

A site returns HTML you have been parsing and something broke, or you are about
to build a new server and have not yet found the endpoint behind the page.

## Prerequisites

- The page open in the controlled Chrome (`npm run browser`), with the token from
  `tools/browser/.token`.
- Nothing authenticated yet. Do the unauthenticated pass first.

## Steps

1. Interact once — search, filter, paginate — so the interesting requests exist.
2. `POST /eval` with a pure-ASCII script that lists them:

   ```js
   JSON.stringify(performance.getEntriesByType('resource').map(e => e.name)
     .filter(u => /\/api\/|json|graphql/.test(u)).slice(0, 40))
   ```

3. Match the shape: `__NEXT_DATA__` (Next.js), `window.__NUXT__` (Nuxt),
   `/wp-json/` (WordPress REST), `/feeds/posts/default?alt=json` (Blogger),
   one POST endpoint with `graphql` in the name, otherwise plain `/api/v1/...`.
4. Call the candidate **twice with different parameters**. A constant response
   is a cached page, not an API.
5. Compare the returned count with the number the page shows.
6. Read pagination from the response itself (`per_page` + `X-WP-Total`,
   `has_more`, `next_cursor`, offset/total).
7. Call it with no session cookie. 401/403 means the endpoint needs a jar from
   `sessions/` — then it belongs in a server, not a shell command.
8. Record the endpoint and one real response snippet in
   `servers/<site>/docs/01-flow.md`.

## Verification

All four must hold, or you have not found an API:

- two different parameter sets return different, query-matching data;
- the count matches what the page renders;
- pagination is explainable from the response alone;
- the shape is stable across the two calls (same keys).

## Pitfalls

- One successful call proves nothing; endpoints that echo a cached page look
  identical to real APIs on a single call.
- `performance` only shows resources loaded since navigation — reload and
  re-run if the list looks empty.
- An `/eval` script containing an accented character arrives mangled
  (`docs/LEARNINGS.md`, encoding entry). Keep scripts ASCII; use
  `String.fromCharCode(233)` when you truly need a non-ASCII character.
- Never paste cookie or `Authorization` values into a shell command, a note or a
  chat: authenticated reads go through `packages/core` and the session jar.
- A `wp-json` route index (`/wp-json/`) lists routes that may be disabled for
  public access; the index is not a permission.
- Confirmed 2026-11-19: `https://www.emploi-tunisie-travail.com/wp-json/wp/v2/posts`
  answers 200 with `id`, `date`, `link`, `title.rendered` for `_fields=id,link,date,title`.
