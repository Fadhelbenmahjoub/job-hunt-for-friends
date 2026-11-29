# freelancermap: verified site behaviour

Everything below was observed on 2026-11-15 with a signed-in Basic account,
unless marked otherwise.

## Session

- Authentication cookies: `PHPSESSID` (session) and `REMEMBERME` (long-lived).
  Nothing else is needed; analytics cookies are not sent.
- Plain HTTPS requests work; no bot check was met.
- Logged out: private pages answer `302` to `/login`. The server turns that
  into `SESSION_EXPIRED`.
- Logged in is decided from the user object embedded in the page
  (`loggedInUser.id`), never from the status code.

## Where the data is

Pages embed their data as JSON in
`<script class="js-react-on-rails-component" data-component-name="...">`.

| Page | Component | Used for |
|---|---|---|
| `/projects?...` | `ProjectSearch` | results (`initialResults`), total (`initialState.result.count`), applied and watchlist flags (`initialState.meta`) |
| `/project/<slug>` | `ProjectShow` | full project, `meta.appliedInfo`, `loggedInUser.metaBag` (quota), `profiles` |
| `/my_account.html` | `Dashboard` | account and profile summary |
| `/watchlist_projects.html` | `ProjectMemoListShow` | watchlist |

JSON endpoints:

| Endpoint | Method | Status |
|---|---|---|
| `/api/conversations` | GET, `Accept: application/json` | verified live |
| `/api/conversations/unread-counts` | GET | verified live |
| `/api/conversations/<id>/reply` | POST multipart, field `message` | read from site code, not yet sent |
| `/api/memolist_projects.json` | POST JSON `{project: "/api/projects/<id>", status: "gemerkt"}` | read from site code, not yet sent |
| `/api/projects/apply` | POST multipart | verified live 2026-11-23 (Aiyana `3011797`) |

Other `/api/*` resources answer only `application/ld+json`, and item GETs such
as `/api/projects/<id>` redirect to login, so pages are the source for reads.

## Search

- 22 results per page, fixed. Page parameter: `pagenr`.
- Parameters: `query`, `remoteInPercent[0]` (`100` remote, `50` hybrid, `0` on
  site), `projectContractTypes[0]` (`contracting`, `permanent_position`,
  `employee_leasing`), `countries[n]` (numeric ids: 1 Germany, 2 Austria,
  4 United Kingdom, 8 Italy, 134 Tunisia), `sort` (`1` newest),
  `hideAppliedProjects`.
- The international site hides German-speaking-market projects by default
  (`excludeDachProjects: true` in the page state), so totals are small.
- Projects are addressed by slug (`/project/<slug>`). `/project/<id>` is 404.

## Applying

- Basic plan: 10 applications per month (`metaBag.maxApplications`,
  `remainingApplications`).
- Fields sent by the site's form: `user` (`/api/users/<id>`), `project`
  (`/api/projects/<id>`), `body` (the letter), `sendEmail`, `sendPhone`,
  `profile` (profile id), optional `dataPrivacyAccepted`, `uploadedFiles[]`,
  `profileAttachmentIds`, `vCard`.
- Some projects have a `customForm` (poster's own questions) or go through a
  partner (`/api/projects/apply-jobg8`). The server refuses those with
  `UNSUPPORTED` and the URL, so they are applied to in the browser.
- `apply_project` has a real `dry_run`; submitted text from the approved dry run
  unchanged. It writes the JSON + TXT receipt and tracker row itself, but **not**
  `docs/SUBMISSIONS.md` — append that line manually.
- Success is confirmed by re-reading the project page: `meta.appliedInfo.hasApplied`.
  After Aiyana `3011797`, `get_project` reported `applied: true`,
  `cannot_apply_reason: "Already applied."`
- The submit result's `quota` block is a stale pre-POST snapshot: it showed 10
  remaining / 0 used beside `remaining_applications: 9`. Use
  `remaining_applications` or a fresh `get_site_info` read (9 / 1 confirmed).
- The site also offers 3 AI-written application texts per account; not used.

## Partner application forms (verified 2026-11-25)

Projects imported from the jobg8 network (`project.importer` is a number, e.g. 57)
carry a `customForm` that is the partner ATS form, not a freelancermap field list.
Measured on `it-operations-major-incident-bcdr-manager-dv-cleared` and
`business-systems-configuration-manager-sc`: 9 fields — email (prefilled), first and
last name (prefilled), home telephone, "What qualifies you to work in the UK?"
(combobox), availability / notice period (combobox), salary expectation GBP
(combobox), CV upload (required) and cover-letter upload (optional).

- `get_project` now returns `imported_from` and a readable `custom_form`:
  `[{field, label, type, required, choices: [{label, value}], answer}]`.
- `can_apply` is `false` for these projects with the reason
  "Partner application form with extra questions: apply in the browser.", because
  `apply_project` posts `/api/projects/apply` and cannot answer or upload files for
  the partner endpoint.
- `apply_project` raises `UNSUPPORTED` (before the quota check, after the duplicate
  check) with the question labels and the same structure in `details`, so the human
  sees exactly what to answer in the browser. A real submission is then recorded
  with the hub's `record_application`.

## Profile summary (verified 2026-11-25)

`/my_account.html` embeds the `Dashboard` component with the full profile. The
stored rates are **cents** under `paymentInformation`:

```
"paymentInformation": {
  "currencyCode": "EUR",
  "comment": "Negotiable depending on contract length, scope, and project duration. Excl. VAT / Net rates.",
  "dailyRateInCents": 32000,
  "hourlyRateInCents": 4000
}
```

`get_account` used to read `hourlyRate` / `dailyRate` (which do not exist) and
`profile.skills` (which is an HTML bio, not an array), so a complete profile
looked empty: `hourly_rate: null`, `skills: null`. It now returns
`hourly_rate: 40`, `daily_rate: 320`, `rate_currency`, `rate_comment`,
`skills_count: 27` and `completion: 95` for this account, plus a 400-character
plain-text `about_me` and the `edit_url`.

The edit form (`/profile/<id>/form`) is a `ProfileEdit` component. The field names
its forms post are visible in the HTML: `title`, `aboutMe`, `hourlyRate`,
`dailyRate`, `paymentComment`, `availability`, `travelType`,
`form[categories][newSkillIds]`, `form[personalData][languageSkills][n][...]`.
No profile-writing tool exists yet; the rates can be edited in the browser, and a
follow-up could post those fields the same way `update_cv` does for Bayt.
