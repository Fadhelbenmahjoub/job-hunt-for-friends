# TunisieJob flow discovery

Verified: 2026-11-15 against `https://tunisiejob.tn` with the candidate account
`ahmedbensalah`.

## Canonical host

`https://tunisiejob.tn` — `www.tunisiejob.tn` answers `301` to the bare host. Using `www.` breaks
cookies and CSRF validation, so the MCP always uses the bare origin.

## Session

Cookies:

- `sessionid` — Django session
- `csrftoken` — CSRF cookie
- `messages` — flash message digest

Django **rotates `sessionid` on every response**, including plain GETs. The client therefore writes
the jar to disk right after each response; without that, a following process boots from a stale
session and silently loses the saved profile/applications.

Login: `POST /login/` with `csrfmiddlewaretoken`, `username`, `password`, `remember_me` → `302
/dashboard/`.

Registration: `POST /register/candidate/` with `csrfmiddlewaretoken`, `first_name`, `last_name`,
`email`, `username`, `password1`, `password2`, `terms=on`, `phone_country_code`, `phone` → `302
/dashboard/`. No email verification is required.

Dashboard: `/dashboard/` → `302 /dashboard/candidate/`.

## Search

`GET /jobs/?q=<query>&location=<city>&contract=<type>&industry=<sector>&sort=recent|company|salary&page=N`

- Result count text: `N offres avec les critères actuels`.
- 24 cards per page; the `page` parameter works although the rendered pagination has no links.
- Cards are `a.job-card`:

```html
<a href="/jobs/<24-hex>/" class="job-card tj-carte tj-carte-interne"
   data-source="plateforme rh" data-title="..."
   data-company="..." data-location="..." data-contract="..."
   data-date="2026-11-13" data-industry="..." data-internal="1"
   data-description="...">
```

- Internal cards add `tj-carte-interne`; aggregated cards only carry `tj-carte`.
- External hrefs look like `/jobs/external/<source>/<source-id>/<slug>/`.
- `data-internal` is present but the class is the reliable marker.

`q` matches more than titles: `q=react` returns maintenance roles that mention React in their body
and `q=développeur` returns 8 offers. Always filter titles client-side.

## Job detail

`GET /jobs/<id>/` (internal) or `/jobs/external/<source>/<id>/<slug>/` (aggregated).

JSON-LD `JobPosting` provides `title`, `description`, `datePosted`, `validThrough`,
`employmentType`, `hiringOrganization`, `jobLocation`, `identifier`, `directApply`, `baseSalary`,
`educationRequirements`, `experienceRequirements`.

DOM:

- `.tj-oi-h1` — title
- `.tj-oi-faits div` — `Contrat`, `Mode de travail`, `Salaire`, `Expérience`, `Niveau d'études`,
  `Secteur`
- `.tj-oi-meta` — company and `city, region, country`
- `a.tj-oi-action[href="/jobs/<id>/apply/"]` — internal apply CTA
- `a.tjo-postuler` — aggregated offer CTA (source site)
- `Offre publiée sur <source> – vous postulerez sur leur site.` — source label
- mailto links inside the description for offers that accept email applications

Expiry: `validThrough` in the past, or text `offre expirée / clôturée / n'est plus disponible`.

Applied marker: `Vous avez déjà postulé` / `déjà candidaté`.

The canonical id must come from the URL, not JSON-LD `identifier`: `parseJobId` yields the hex id
in-site and `<source>:<source-id>` for aggregated offers, keeping search cards and detail pages
consistent (`tanitjobs:2073741`).

## Apply form

`GET /jobs/<id>/apply/` (requires the session cookie).

```html
<form method="post" action="/jobs/<id>/apply/">
  <input type="hidden" name="csrfmiddlewaretoken" value="...">
  <textarea name="cover_letter"></textarea>
  <button type="submit">Envoyer ma candidature</button>
</form>
```

The page also shows the applicant block used for the application:

- Nom complet — `<your name>`
- Email — `candidate@example.com`
- Téléphone — `20123456`
- Expérience — `3 ans`

No CV file is uploaded: the site attaches the CV generated from the candidate profile. Profile
completion therefore directly affects the application.

`POST /jobs/<id>/apply/` with `csrfmiddlewaretoken` and `cover_letter` (optional but recommended;
30–8000 chars enforced by the MCP). A `403` means the CSRF token rotated — refetch the form.

Success markers are matched loosely (`candidature envoyée`, `votre candidature a été envoyée`,
`postulation réussie`); already-applied text is matched first and raises `ALREADY_APPLIED`.

## Applications

`GET /mes-candidatures/` — heading `N candidatures envoyées`. With no submissions the page shows
`0 candidatures envoyées`. Rows link back to `/jobs/<id>/`.

## Candidate profile

`GET /profile/candidate/` — one whole-form `POST /profile/candidate/`.

Scalar fields: `first_name`, `last_name`, `phone_country_code`, `phone`, `governorate`, `location`,
`experience_years`, `desired_position`, `desired_salary`, `availability`
(`immediate|2_weeks|1_month|negotiable`).

- The `governorate`/`location` selects are **empty in the HTML**: they are populated by JavaScript
  from `GET /accounts/api/tunisia-locations/` (keys = governorates, values =
  `{delegation, localite, cp}`).
- The saved locality is only rendered in the inline bootstrap script:
  `const currentLocation = "Sousse Khezama";`, and the governorate is derived client-side from it.
- `parseProfilePage` reads that constant, and the client resolves the governorate by matching the
  locality in the locations API.

Skills: hidden input `skills`, JSON array (the site still reads legacy comma-separated values).
`GET /accounts/api/competences/` returns `{competences: [...]}` with ~17 810 French ROME-style
sentences ("Concevoir une application web"), not technology names — match with word boundaries,
because naive substring matching hits "anesthésie" for "nest". Save technology names as free text
when no vocabulary entry exists.

Experiences: `exp_title_N`, `exp_company_N`, `exp_start_N`, `exp_end_N`, `exp_description_N`
(`YYYY-MM`, empty end for a current role).

Education: `edu_degree_N`, `edu_school_N`, `edu_year_N`, `edu_field_N`. Degrees: Baccalauréat,
BTS, Licence, Licence Professionnelle, Master, Master Professionnel, Ingénieur, Doctorat, Autre.

Certificates: `cert_name_N`.

The profile page is served from a short-lived cache: an immediate `GET /profile/candidate/` after a
successful POST returns the pre-save state. Read-after-write must append a cache-buster
(`GET /profile/candidate/?t=<epoch-ms>`) or every save looks like a no-op. `updateProfile` and
`getProfile` both do this.

Completion text: `Profil complet à N %`; the initial account sat at 12 % (localisation, objectifs,
expérience, formation, compétences, certificats all missing) and reached 100 % after one complete
POST.

Other endpoints:

- `GET /accounts/api/job-positions/` — desired-position vocabulary
- `GET /accounts/api/certificates/` — certificate vocabulary

## Offer inventory (rechecked 2026-11-23)

- 537 offers, of which 37 are internal (24 on page 1, 13 on page 2); pages 3+ return no cards.
- None of the 37 in-site offers is a software/IT role: industrial, marketing, admin, design,
  Amazon operations. `Recrutement des Ingénieurs À Soliman` (6aed9fb523f66fbc2f73c8d7) is
  mechanical/electrical engineering in agro-food — not a fit for Génie Informatique.
- Every IT offer in search results is an aggregated card (`internal: false`) mirroring TanitJobs
  or Keejob. `apply_job` only accepts in-site hex ids; apply to the source through its own MCP.
- 2026-11-23 screening: Contoso `tanitjobs:2062970` (Full-Stack Product Engineer — Mobile, Web
  & Applied AI, posted 23/11, valid 23/12) was open and not on record; Initech
  `tanitjobs:2077694` is the same Python/IA role at the same employer as 2073059, already applied
  to on 14/11 — skip. Golden Horizon 2075980 is junior-only (under one year, 1300 DT), TMS
  2066378 needs WinDev/WebDev, 2064023 is a technician role — all skipped.

## Rate limits

- 2 concurrent requests
- 250 ms minimum gap
- 2 retries on 429/5xx with linear backoff
- 30 s timeout

## Fix verified 2026-11-25
`apply_job` accepts `url` as well as `job_id`. Aggregated (external) offers now
return `EXTERNAL_APPLICATION` with the source URL instead of a schema error.
Use `url` for `/jobs/external/...` offers.

## Empty applications list (verified 2026-11-26)

`/mes-candidatures/` on an account with no applications still renders the site
navigation, which contains `/jobs/` and `/jobs/international/` links.
`parseApplicationsPage` collected every `a[href*="/jobs/"]`, so `list_applications`
returned `total: 0` with two rows titled "Offres d'emploi" and "International",
both with no status and no date. `parseJobId` falls back to the URL when no job id
matches, so the parser now skips any link whose id equals its URL: only real job
links (24-hex internal id or `external/<source>/<id>`) become rows.

## Profile and session (verified 2026-11-26)

After signing in in the controlled browser and running `npm run session -- tunisiejob`,
`get_profile` reports `completion: 100`, `missing: []`, 15 skills, 7 experiences,
4 education entries and the TOEIC 700 certificate; `desired_position` is the site's
"Développeur / Développeuse web" label. The smoke test passes with `applications_total: 0`
(the account has no in-site application; the receipts folder holds only profile backups).
