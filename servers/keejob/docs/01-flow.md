# Keejob â€” authenticated flow discovery

Verified: 2026-11-14

## Session

Cookies:

- `sessionid`
- `csrftoken`

Authenticated account:

- Candidate: <your name>
- Email: `candidate@example.com`
- Profile completion: **85%**
- CV document ID: **1000001** (French full CV, 2 pages)
- Existing applications: 9 before this session

## Search

`GET /offres-emploi/?keywords=...`

Search cards are `<article>` elements with:

- `h2 a` â€” job title and URL
- `p a[href*="/entreprises/"]` â€” company
- `i.fa-industry` â€” sector tag
- `i.fa-briefcase` â€” contract type
- `div.mb-3 p` â€” summary
- `i.fa-map-marker-alt` â€” location
- `i.fa-clock` â€” publication date

Total is in text: `N offres d'emploi trouvÃ©es`.

## Job detail

`GET /offres-emploi/{id}/{slug}/`

JSON-LD `JobPosting` provides:

- `title`
- `description`
- `datePosted` / `validThrough`
- `employmentType`
- `jobLocation.address`
- `hiringOrganization`

Apply link:

`/offres-emploi/{id}/postuler/`

Favorite endpoints:

- `POST /offres-emploi/{id}/add-to-favorites-htmx/`
- `POST /offres-emploi/{id}/remove-from-favorites-htmx/`

Both require `X-CSRFToken` and `Referer`.

## Profile sections

| Section | URL |
|---|---|
| Personal | `/jobseeker/profile/personal-informations/` |
| Professional | `/jobseeker/profile/professional-informations/` |
| Degrees | `/jobseeker/profile/studies-and-degrees/degree/` |
| Experiences | `/jobseeker/profile/experiences/experience/` |
| Languages | `/jobseeker/profile/languages/language-skill/` |
| Skills | `/jobseeker/profile/skills/skill/` |
| Further info | `/jobseeker/profile/further-informations/` |

Each page contains a Django form with `csrfmiddlewaretoken` and section-specific fields.
The MCP parses every field and preserves current values while applying overrides.

## Documents / CV

List:

`GET /jobseeker/documents/other/`

Each `li.jobseeker-list-item` contains:

- title (`p.font-medium`)
- metadata (`p.text-sm`) â€” type, size, update date, visibility, views
- `hx-post="/jobseeker/documents/other/{id}/main-cv/"`
- preview/download URLs
- edit/delete actions

Upload:

`GET/POST /jobseeker/documents/other/new/`

Fields:

- `title`
- `document` (file)
- `visibility` (`1` public, `2` private)
- `is_main_cv`

## Cover letters

List: `GET /jobseeker/documents/cover-letters/`

Create: `GET/POST /jobseeker/documents/cover-letters/new/`

Fields:

- `title` (max **50 characters**)
- `content`

## Apply form

`GET /offres-emploi/{id}/postuler/`

Fields:

- `csrfmiddlewaretoken`
- `attachment_confirmation=required`
- `profile_only_confirmed`
- `country` (default `788` Tunisia)
- `region` (default `Sousse`)
- `phone_numbers` (`216::20123456`)
- `attached_cover_letter` (saved cover letter ID)
- `saved_cover_letter_content`
- `attached_docs` (one or more document IDs)
- `main_cv` (one document ID)
- `screening_<id>` (one radio per recruiter question, values `true`/`false`, **required, no default**)

The form is Alpine.js-driven but posts as standard multipart form data.

Recruiter screening questions live in `#screening-questions`, one `<div>` per question with the wording in
`p.jobseeker-form-label` and `<label>Oui</label>` / `<label>Non</label>` radios. They are mandatory and have no
default, so posting without them makes Django re-render the page with a 200 and no application. `apply_job`
therefore parses them first, accepts `answers` keyed by field name (`"Oui"`, `"Non"`, `true`, `false`), and
throws `MISSING_ANSWERS` with the question text before posting anything. Never invent an answer: these are
statements about the candidate.

Important: Django CSRF requires a strict same-origin `Referer` header on POST. Without it the server returns **403 CSRF verification failed**.

## Applications

`GET /jobseeker/my-applications/`

List items:

- title
- company
- application date (`dd/mm/yyyy`)
- status (`En attente`, etc.)
- application detail URL `/jobseeker/applications/{id}/`
- `Offre clÃ´turÃ©e` marker

## Favorites

`GET /offres-emploi/favorite-jobs/`

## Saved searches

`GET /offres-emploi/saved-searches/`

## Rate limits

- 2 concurrent requests
- 250 ms gap
- 2 retries on 429/5xx

## Receipts and tracker

A confirmed application writes JSON + TXT receipts to `work applications\receipts\keejob` and appends one normalized row to `applications\tracker.md` under `## Auto-recorded applications (MCP)`. The append is duplicate-safe (portal + job id) and never rewrites hand-written sections. Keejob removes the apply CTA and prints `Vous avez déjà postulé` after a successful application; the parser reports that as `applied: true`, not as a closed offer.

**Double-submission guard (2026-11-20).** The job page is cached for two minutes, so `applied` read from it is stale right
after a submission. `apply_job` now clears the job cache before checking and after succeeding, and refuses (`ALREADY_APPLIED`)
when a receipt for the same job id or url exists. Keejob receipts carry no `portal` field, so the receipt lookup must not
filter on one. A call made twice 10 s apart on 2026-11-19 had produced two receipts, two tracker rows and a duplicate cover letter.

## Profile editing

`update_profile` uses plain HTTP form posts (no browser): `get_form` returns the fields, `update_profile` posts them.
`get_profile` returns `record_ids` for degrees, experiences, languages and skills, so an edit can target one record.
Traps: the experience form requires `region` (a select that the page fills with JavaScript, so it is missing from the
HTML: send "Sousse"), a degree in progress still needs an end year, and the site answers 200 with an error list when
a required field is missing. `formErrors` reads `.errorlist, .invalid-feedback, [class*='error'], [role='alert']`;
always read the profile back after an edit. On the apply page that markup is absent: when the POST is refused,
`errorSentences` scans the visible text instead so the caller sees the site's own wording rather than a generic
"did not confirm". contract_type: 1 CDI, 2 CDD, 3 SIVP, 4 Fonction publique, 5 Freelance,
6 Interim, 7 Stage/PFE, 8 Saisonnier, 9 Stage. Degree status: 1 Obtenu, 2 Non valide, 3 En cours.


## Closed postings (verified 2026-11-23)
`get_job` returns `closed: true` for a listing that is still displayed with a future
`valid_through` date. `apply_job` then refuses with `JOB_CLOSED`. Read `closed`
before writing a cover letter; do not treat `valid_through` as proof the role is open.

## 2026-11-23 - Search pagination and rate limit
`search_jobs` returns **15 cards per page**, not 16, while `total` is the full match count (e.g. informatique: total 193, count 15). A sweep that stops when `count < 16` misses most pages: loop until `count == 0` (about 13 pages for 193 results). Accented query terms are not normalised (`d%C3%A9veloppeur` returns 0; unaccented `developpeur` returns 15). Rapid sequential page calls can return `Search returned 404` / `UPSTREAM_UNAVAILABLE`; retry the page or slow the sweep. These are read-only effects; no job data is lost.
