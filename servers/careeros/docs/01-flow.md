# CareerOS: verified site behaviour

Observed on 2026-11-15 with a signed-in student account (a business school),
unless marked otherwise.

## Session

- Sign-in goes through an identity provider (Auth0). The app keeps a bearer
  token in `localStorage["token"]` of `https://app.thecareeros.com`.
- There is **no usable cookie**: an exported cookie jar contains analytics
  cookies only. Do not ask the human for cookies for this site.
- Every API call is made from inside the signed-in page of the controlled
  browser (`fetch` with `Authorization: Bearer <token>`). The token stays in the
  page; the server never reads it out.
- Signed out: no token in localStorage, or the API answers 401. The server
  raises `SESSION_EXPIRED` and the human signs in in the controlled browser.
- `GET /api/v1/users/self` includes a `chat_token`. It is dropped by the mapper
  and must never be returned by a tool.

## API (same origin, `https://app.thecareeros.com`)

| Call | Purpose | Status |
|---|---|---|
| `GET /api/v1/users/self` | account | verified live |
| `GET /api/v1/users/self/profile` | profile, sections, completeness | verified live |
| `GET /api/v1/jobs/search?page=N&...` | search, 20 per page, `{jobs, total}` | verified live |
| `GET /api/v1/jobs/<uuid>` | one job | verified live |
| `GET /api/v2/applications` | tracker board entries | verified live |
| `POST /api/v2/jobs/<uuid>` body `{}` | save a job to the tracker | read from site code, not yet called |
| `DELETE /api/v1/jobs/<uuid>` | remove from the tracker | read from site code, not yet called |
| `PUT /api/v1/jobs/<uuid>/apply` body `{apply: true|false}` | mark applied on the tracker | read from site code, not yet called |

`https://api.thecareeros.com/api/...` answers 404 for these: the app uses its
own origin with `/api/v1` and `/api/v2`.

## Search parameters

- `query` is the keyword parameter (`search`, `q`, `title`, `keyword` are ignored).
- `work_modes`: `Remote`, `Hybrid`, `On-Site` (case-sensitive; `remote` returns 0).
- `job_types`: `Full-time`, `Part-time`, `Internship`, `Contract`.
- `locations`: free text, e.g. `Germany`.
- `favorites=true`: only saved companies.
- The site's own filter state also has `sizes`, `industries`, `date_range`,
  `languages`, `required_languages`; not wired into the server yet.

## Applying

CareerOS does not receive applications. Each job carries `linkedin_url` (despite
the name, it is the employer's or job board's application page) and sometimes
`application_email`. The flow is:

1. `get_job` → `apply_url` or `apply_email`.
2. Apply there: the hub's `external_apply` (dry run first) or an approved email.
3. `mark_applied` so the CareerOS tracker matches reality.

## Not built

Profile editing (`PUT /api/v1/users/self/profile`), résumé builder, contacts and
email outreach, events. Route list read from the site's code:
`docs\research\careeros-api-routes.txt` in the workspace.
