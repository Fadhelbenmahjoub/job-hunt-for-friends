# Bayt — authenticated flow discovery

Verified: 2026-11-14

## Session

- Controlled Chrome session, authenticated.
- CV reference: **CV12345678**
- CV completeness: **89%**
- CV attachment: `CV - English.pdf`
- CV ID: **12345678**

Cloudflare Turnstile must be solved manually in the controlled Chrome. Direct HTTP clients get 403.

## CV page

`GET /en/mycvs/`

The page exposes:

- CV reference and score
- CV attachment
- Target job, experience, education, skills, languages
- Inline edit buttons with `data-js-form`

Example `data-js-form` values:

```json
{"name":"targetJob","modal":true}
{"name":"personalInformation","modal":true}
{"name":"experience","itemId":"127786888","modal":true}
{"name":"education","itemId":"95938808","modal":true}
{"name":"skills","modal":true}
{"name":"languagesProfile","itemId":"330829064","modal":true}
{"name":"hobbies","modal":true}
{"name":"socialProfiles","modal":true}
{"name":"certification","itemId":"15586183","modal":true}
```

## CV edit form

`POST /ajax/profile/profile/get-edit-mode-forms/?lang=en`

Required payload:

```text
formName=targetJob
cv_id=12345678
lang=en
wizardMinified=0
modal=1
myCv=1
YII_CSRF_TOKEN=<token>
```

Also send:

```text
X-Requested-With: XMLHttpRequest
X-CSRF-Token: <token>
```

Response is JSON. The form HTML is in `response.data.data`.

## CV save

The returned form posts to the same `get-edit-mode-forms` endpoint with:

- all form fields
- `submit=submit`
- `myCv=1`
- `modal=1`
- `YII_CSRF_TOKEN`

The MCP uses the browser page context so the session and CSRF token are valid.

## Job search

`GET /en/{country}/jobs/{keyword-slug}-jobs/[?page=N]`

The keyword **must** be part of the path: a `?q=` / `?keyword=` / `?country=` query is silently
ignored and returns the whole unfiltered feed (74.6K jobs, no relation to the keyword). Verified
2026-11-15:

| Query | Result |
|---|---|
| `/en/jobs/?keyword=react` | 74.6K jobs, page has no "react" at all |
| `/en/tunisia/jobs/?q=react` | 397 jobs (all Tunisia), unfiltered |
| `/en/tunisia/jobs/react-jobs/` | 9 jobs, all React |

Slug: lowercase, accents stripped, non-alphanumerics collapsed to `-` (`"Node.js"` -> `node-js`,
`"Développeur Full Stack"` -> `developpeur-full-stack`). Without a country the scope is the Middle
East (`/en/jobs/<slug>-jobs/`).

Counts are rounded on the page (`5.9K jobs found`, `74.6K jobs found`) and must be multiplied, not
string-replaced.

Job cards expose `/en/{country}/jobs/{slug}-{id}/` links.

### Which cards are Easy Apply (verified 2026-11-20)

A card is Easy Apply when it contains the `.jb-easy-apply` button (`Easy Apply`, link to
`/en/job/apply/index/{id}/`). `search_jobs` returns this as `easy_apply`, and `external` is its
opposite. **Do not read `data-automation-is_external` on the title link**: it is named backwards
(`1` on every Easy Apply card, `0` on every other one, counted on a 30-card page) and the old
parser's `external` was therefore inverted.

Bayt-native postings have 7-digit ids (`5512038`); ids from about 70 million up are aggregated
listings and hand off to an employer ATS. Easy Apply is concentrated in the 7-digit range, mostly
Saudi, Qatar and UAE direct employers.

**Visiting the apply URL of a hand-off job can register it as an application in the account**
(Bayt records the click-through; the employer receives nothing). Do not use `resolve_apply_targets`
to browse; classify from the search card and use the tool only on jobs you would apply to.

## Tunisia is external-only

Every Tunisia developer listing checked on 2026-11-15 (Devoteam, DXC, Tanit Web, Kaoun,
Vneuron, COGNIRA) redirects `/en/job/apply/index/{id}/` to
`/en/job/apply/external/{id}/`, which is a hand-off page ("You're about to leave Bayt")
with no employer URL in its links. `get_apply_form` therefore never finds
`#applyToJobFormID` there.

Since 2026-11-15 the server recognises that page (`isExternalApplyUrl`) and resolves the
employer destination by following **`/en/job/apply/apply/?id={id}`**, which 302s to the
employer's ATS. Verified live:

- 75156855 (DXC) → `https://dxctechnology.wd1.myworkdayjobs.com/en-US/DXCJobs/job/Platform-Engineer--Full-Stack-Generalist-_51589020` (Workday)
- 66502456 (Kaoun) → `https://kaoun.freshteam.com/jobs/3dn3cHL2Cp_9/software-developer-software-engineer` (FreshTeam)

`get_apply_form` and `apply_job` now return `EXTERNAL_APPLICATION` with
`details.employer_url`; pass that URL to the hub's `external_apply`.

## Job detail

JSON-LD `JobPosting` provides title, description, dates, employment type and location.

Easy Apply URL:

`/en/job/apply/index/{id}/?lang=en&jb_id={id}&BtnView=3`

## Easy Apply form

Form id: `applyToJobFormID`

Fields:

- `YII_CSRF_TOKEN`
- `applyToJobForm[emailField]` (disabled, prefilled)
- `applyToJobForm[mobPhoneAreaCode]` (default 216)
- `applyToJobForm[phoneNum]` (prefilled 20123456)
- `applyToJobForm[cv_id]` (12345678 = My Primary CV)
- `applyToJobForm[emailNotification][]` (`followComp`, `jobAlert`)
- `applyToJobForm[boost_cv_toggle]`
- submit button

The MCP selects the CV and submits; email/phone are already prefilled and email is disabled.

## Applications

`GET /en/myworkspace-j/job-applications/view-applications/`

Application card text contains:

- job title
- company
- location
- `Application status: ...`
- `Date applied: ...`

## Receipts

`C:\Users\<you>\Documents\work applications\receipts\bayt`

## Notes

- Bayt blocks direct HTTP with Cloudflare. Use the browser controller.
- The browser controller must already be past Turnstile.
- The email field is disabled; do not attempt to fill it.
- The apply form uses the primary CV by default.
- `apply_manual` follows the same core driver as the hub: a captcha hands off as
  `needs_captcha` before the submit click, and an ATS login page hands off as
  `needs_account` (e.g. Workday). Both leave the form filled for the human.

## CV editing (direct API)

`update_cv` posts the edit form itself; it does not click through the page. In the signed-in controlled tab it sends
`POST /ajax/profile/profile/get-edit-mode-forms/?lang=en&_=<n>&formName=<form>&cv_id=<id>&wizardMinified=0[&itemId=<id>]&modal=1`
with every field of the form plus `submit=submit&myCv=1&modal=1`, headers `X-Requested-With: XMLHttpRequest` and
`X-CSRF-Token: window.B8v.csrf.token`. Rules learned the hard way:

- Select fields need a `name__v` label companion sent BEFORE the value.
- A hidden twin of a checkbox must carry `0`/`1`, never the text "false" (PHP reads "false" as true).
- The URL must repeat `formName`, `cv_id` and `itemId`; posting to the form's own `action` returns an empty body.
- Success is `Changes saved successfully`; the tool still reads the form back (edits) or looks for a distinctive
  string on the CV page (new entries). A probe string that also appears elsewhere on the CV page gives a false positive.

## Deleting a CV entry

The page's `profileB8.deleteItem(form, id, section)` opens a confirm dialog and then sends
`GET B8v.profile.ajaxGetDeleteUrl` (`/ajax/profile/profile/get-delete-mode/?lang=en`) with
`formName, cv_id, itemId, lang, myCv=1` and the CSRF header. `delete_cv_item` sends that request directly
(dry run by default, then reads the CV page to prove the entry is gone). Clicking the delete icon from a script
does nothing because the confirm is a custom dialog, not `window.confirm`.


## Tool constraint (verified 2026-11-23)
`get_account` must read the CV and the applications sequentially: both operations drive
the one shared Chrome tab. Parallel reads produce
`page.content: Unable to retrieve content because the page is navigating`. The controller
also forgives a client-side-redirect `ERR_ABORTED` on navigation (bayt.com/en/mycvs/ does
this), then waits for the page to settle before returning.

## CV page (`/en/mycvs/`)

`get_cv` reads completion, target job, experience, education, skills, languages
and the "missing" suggestions. Two parsing rules, fixed 2026-11-25:

- **Skills and languages are tag cards, not text runs.** Skills are
  `#skills .tag` spans (the delete link inside each span is stripped); languages
  are `[id^="lang-item-"]` cards with the name in `h6` and the level in
  `.card-content p`. Reading them from `body` text returned empty arrays, because
  `clean()` collapses the whitespace the old splitter relied on.
- **The missing list is filtered.** "Adds 8% ..." belongs to the CV-boost score
  panel, a bare icon button labelled "Add"/"Verify" duplicates the sentence next
  to it, and "Add your CV attachment" is dropped when the page already shows an
  attachment file.

Measured state of the account on 2026-11-25: 82% complete, 22 skill tags
(DEVOPS, PYTHON PROGRAMMING LANGUAGE, TYPESCRIPT, ...), three languages
(English Expert, French Expert, Arabic Native Speaker), CV attachment present,
phone number not verified. Remaining suggestions are phone verification, a video
CV, hobbies and salary. The profile photo is not uploaded.

## Fix verified 2026-11-25
`apply_job` accepts `answers` for Bayt's Job Questionnaire. The questionnaire renders
unlabelled inputs whose labels are often the generic "Additional questions", so an
answer is matched by a fragment of the label first and, when there is no usable label,
by its position in the page (the questions are numbered in the same order as the
fields). Prefilled fields are skipped before the missing check, the answers actually
used are returned as `questionnaire_answers`, and an unanswered question raises
`MISSING_ANSWERS` with the question list. That error now says the apply form was
already accepted, so Bayt may list the application even though the questionnaire was
not submitted. `apply_manual`'s error text points to `preview_manual_application`.
The positional path has not been met live since 2026-11-25.

## Apply-form states (verified 2026-11-25)

`get_apply_form` used to fail with `UPSTREAM_UNAVAILABLE "Bayt apply form not found."`
whenever the job had no Easy Apply form. It now reads the page it landed on and says
which state it is:

- the page shows "Manage Application" (or already-applied text) → `ALREADY_APPLIED`;
- "no longer accepting / closed / expired / filled" → `JOB_CLOSED`;
- anything else → `APPLICATION_REJECTED` with a page excerpt and the parser's message.

Measured on 10 "software engineer" cards: every one was already applied to, so the
live smoke test no longer checks a fixed job id (5502126 was applied to on 2026-11-20).
It walks the sample and accepts a specific job-state refusal when no open listing is
left; `apply_form_email` is null in that case instead of the test failing.
