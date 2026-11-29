# TanitJobs â€” authenticated flow discovery

Verified: 2026-11-14

## Session

Cookies used:

- `PHPSESSID`
- `session_key`

The authenticated account showed:

- Candidate: <name> the candidate
- Email: `candidate@example.com`
- CV ID: `1000002`
- CV file: `the candidate_Ben_Salah_-_Ingenieur_Logiciel_Full-Stack.pdf`

## Search

`GET /jobs/?listing_type[equal]=Job&action=search&keywords[all_words]=dÃ©veloppeur&GooglePlace[location][value]=...&GooglePlace[location][radius]=50`

The page returns:

- `.sj-results-count` â€” total results
- `input[name="searchId"]` â€” session search ID
- `.sj-job-card` â€” list of 22 cards
- pagination: `?searchId=<id>&action=search&page=N`

Each card exposes:

- job ID in the `id` attribute
- `.sj-card-title a`
- `.sj-card-company a`
- `.sj-card-tags .sj-loc`
- `.sj-card-tag.sj-type`
- `.sj-card-desc`
- `.sj-card-date`
- logo and featured marker

## Job detail

`GET /job/{id}/` redirects to the canonical slug URL.

Structured data is available in JSON-LD:

```json
{
  "@type": "JobPosting",
  "title": "...",
  "datePosted": "...",
  "validThrough": "...",
  "description": "...",
  "employmentType": ["FULL_TIME"],
  "jobLocation": {"address": {"addressLocality": "...", "addressRegion": "..."}},
  "hiringOrganization": {"name": "...", "sameAs": "...", "logo": "..."}
}
```

DOM markers:

- `.btn-apply[data-applied='applied']` â€” already applied
- `.tj-expiree` â€” expired
- `.tj-btn-sauver.est-sauvee` â€” saved
- `.detail-offre` â€” views and applicant count

## Apply form

`GET /apply-now/?listing_id={id}&ajaxRelocate=1`

Form:

```html
<form id="apply-form" method="post" enctype="multipart/form-data" action="/apply-now/">
  <input type="hidden" name="is_data_submitted" value="1">
  <input type="hidden" name="listing_id" value="...">
  <input type="hidden" name="id_resume" value="1000002">
  <input name="name" value="<name> the candidate">
  <input name="email" value="candidate@example.com">
  <input name="phone" value="20123456">
  <select name="id_resume">
    <option value="1000002" selected>IngÃ©nieur Logiciel Full-Stack</option>
  </select>
  <input type="file" name="file_tmp">
  <textarea name="comments"></textarea>
</form>
```

No CSRF token is present on the apply form.

Success marker:

```text
Votre demande a Ã©tÃ© envoyÃ©
```

Employer screening questions use `answer[...]` textareas and are required when marked `*`.

## Applications

`GET /system/applications/view/`

Cards use `.cc-app-card` with:

- `.cc-app-title a`
- `.cc-app-company`
- `.cc-app-meta` â€” applied date, candidates, posts
- `.cc-app-status` â€” En attente / DisqualifiÃ© / Nouveau
- `data-status`

## Saved jobs

Toggle:

`POST /system/classifieds/saved_listings/`

Form fields:

- `action=toggle`
- `listing_id={id}`

Returns JSON `{ success, saved }`.

Saved page:

`GET /system/classifieds/saved_listings/`

## On-site resume (profile) editing

`GET /edit-resume/Experience/<resumeId>` and `/edit-resume/Education/<resumeId>` (the resume id is in the
path; without it the site says "Vous n'etes pas le proprietaire"). Each page holds ONE whole list:

- Read: the list is embedded in the page script as `experiences.push({title, org, start_date, end_date, desc, is_current})`
  (`educations.push` for education). Strings use addslashes escaping (`\'`) and can contain raw line breaks.
- Write: the page builds hidden fields from that list in the browser and "Valider" posts them all as
  `multipart/form-data` to the same URL: `action=save_info`, `listing_id=`, `form_token`, section marker
  (`Experience=689` on the experience page), then per entry `WorkExperience[WE_JobTitle|WE_Company|WE_From|WE_To|WE_Iworkhere|WE_Description][n]`
  or `Education[ED_DegreeSpecialty|ED_UniversityInstitution|ED_From|ED_To|WE_Istudyhere][n]`, and finally an empty
  `action_add`. Dates are `01/MM/YYYY`; a current entry posts today's date as its end. A 200 that redirects to the next
  step is NOT proof: the site silently ignores a post it dislikes (missing `action_add`, dates not in DD/MM/YYYY), so
  always read the list back.
- There is no per-entry API, so the tools replace the whole section. `set_resume_*` is a dry run unless `confirm=true`,
  writes the old list to `receipts\tanitjobs\resume-<section>-before-<time>.json`, posts, reads back and fails if it differs.
- Descriptions are experience-only. The editor has no skills or language list in these two sections.

## Important behavior

- Sending a `Referer: https://www.tanitjobs.com` header causes **403**. The client omits `Referer`.
- Search pagination depends on the session `searchId`; page 2+ uses `?searchId=...&action=search&page=N`.
- The apply form pre-fills the profile email. The MCP uses that value by default to avoid typos.
- Applying twice is blocked by the site; the job page sets `data-applied='applied'`.
- Some listings are closed/filled immediately after submission; the applications page shows `Offre clÃ´turÃ©e â€” poste pourvu`.
- The site is session-based; expired cookies require a fresh cookie export.

## Rate limits

The client uses:

- 2 concurrent requests
- 250 ms minimum gap
- 2 retries on 429/5xx

## Receipts and tracker

Every confirmed submission writes JSON + TXT receipts to `work applications\receipts\tanitjobs` and appends one normalized row to `applications\tracker.md` under `## Auto-recorded applications (MCP)`. The append is duplicate-safe (portal + job id) and never rewrites hand-written sections.

## Apply-form refusal versus duplicate (verified 2026-11-25)

`GET /apply-now/?listing_id=<id>&ajaxRelocate=1` returns no `#apply-form` when the
listing cannot be applied to, and the page then carries one `div.alert`:

- "Vous avez déjà postulé à ce poste" — the account already applied. `get_apply_form`
  and `apply_job` now raise `ALREADY_APPLIED` (it used to be `APPLICATION_REJECTED`,
  which read like a failure and hid the duplicate).
- anything else (expired, closed, paused) stays `APPLICATION_REJECTED` with the
  site's own sentence.

The live smoke test used to check a fixed listing (2066378) that had meanwhile been
applied to, so it failed against a healthy server. It now walks the search cards and
uses the first listing that still returns a form.
