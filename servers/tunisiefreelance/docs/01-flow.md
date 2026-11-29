# Tunisie Freelance: verified site behaviour

Observed on 2026-11-15. Marketplace in the Upwork style: clients post jobs,
freelancers send proposals, and each proposal costs **units** (credits).

## Session: read this before touching auth

- Login cookies: `refreshToken` (httpOnly, JWT, ~7 days) and `csrfSecret`.
- **The refresh cookie is single-use.** `POST /api/user/refresh-token` returns an
  access token AND a new `refreshToken` cookie; the old one is rejected with
  `auth.invalid_or_expired_refresh_token` (HTTP 403) from then on.
- Consequence: an exported cookie file works exactly once. A probe that refreshes
  without saving the new cookie kills the login (this happened on 2026-11-15 and
  the user's pasted cookies became useless).
- Therefore this server never keeps the cookie in a file. All account calls run
  inside the signed-in controlled browser, on the bare JSON page
  `https://tunisiefreelance.tn/api/csrf-token` (same origin, so the browser
  attaches and rotates its own cookies; the site's app is not running there, so
  it cannot refresh at the same moment). The short-lived access token is kept in
  that page's `sessionStorage` and reused until 30 s before it expires.
- Signed out: the refresh call answers 403 and the server raises `SESSION_EXPIRED`
  asking the human to sign in at `https://tunisiefreelance.tn/fr/login`.

## API (`https://tunisiefreelance.tn/api`)

| Call | Auth | Status |
|---|---|---|
| `GET /csrf-token` → `{csrfToken}` | none | verified |
| `POST /user/refresh-token` (header `X-CSRF-Token`) → `{accessToken, user}` | refresh cookie | verified |
| `GET /jobs?search=&category=&page=&limit=` → `{jobs, pagination}` | none | verified |
| `GET /jobs/by-slug/<slug>` → `{job, clientStats, activity}` | none | verified |
| `GET /applications/my?limit=&page=` | bearer | verified (read before the cookie died) |
| `GET /user/me`, `GET /jobs/saved` | bearer | read from site code, not called |
| `POST /jobs/<id>/save` | bearer + CSRF | read from site code, not called |
| `POST /applications` | bearer + CSRF | read from site code, not called |

Writes need `Authorization: Bearer <access>` and `X-CSRF-Token` (a fresh
`/csrf-token`); the site also adds a `meta` analytics object that the server omits.

## Search

- `search` is the keyword filter (`q`, `query`, `keyword` are ignored and return the
  whole board). `category` is exact: `web-development` (194 jobs), `design`,
  `marketing`, `video`, `education-tutoring`...
- Jobs are addressed by slug (`/fr/jobs/<slug>`). Titles and descriptions are mostly
  French or Arabic. `unitsCost` is typically 8 to 15 units.

## Applying (payload read from the site's own apply page, not yet submitted)

`POST /api/applications` body:

```json
{ "jobId": "<_id>", "coverLetter": "...", "proposedRate": {"type": "fixed|hourly", "amount": 1500, "currency": "TND"},
  "estimatedDuration": "<delivery time, the page validates it as days>", "bidAmount": 0,
  "attachments": [], "screeningAnswers": ["..."] }
```

- Required by the page: cover letter, rate, delivery time, one answer per screening
  question. Contact details in the letter can be blocked by the site
  (`application.proposal_no_contact_or_full_name`).
- `estimatedDuration` is the site's enum, not a raw day count (verified 2026-11-25):
  `delivery_days` <=30 → `less_than_one_month`, <=90 → `one_to_three_months`,
  <=180 → `three_to_six_months`, else `more_than_six_months`. Raw numbers get HTTP 400.
  `bidAmount: 0` is inferred from the page's state; confirm on first supervised submit.
- Success is confirmed by finding the job in `GET /applications/my`.
