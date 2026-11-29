# Talents2Germany candidate app — verified behaviour

Everything below was verified live on **2026-11-25** unless marked otherwise.

## 1. What the site is

`candidate.talents2germany.de` is the candidate app of Talents2Germany, a German
job-placement portal for international engineers. It is a **Next.js App Router**
single-page app; the public API host is `candidate-api.talents2germany.de`
(Laravel).

## 2. Login / session — token cookie

- The site authenticates with a single **HttpOnly cookie named `token`** on
  `candidate.talents2germany.de` (a JWT; `sub` is the numeric account id, 14836).
- The cookie was supplied by the human on 2026-11-24 and stored ONLY in
  `work applications\sessions\talents2germany-cookies.json`, loaded via the core's
  `cookieFile("talents2germany")`. Never print or log the value.
- Positive signed-in signal: the profile HTML contains `candidateData` with a
  `candidate.candidate_id`. A login page returning HTTP 200 is NOT proof.
- **Cookie rotation was not checked.** If calls start returning signed-out pages,
  ask the human for a fresh cookie.

## 3. How data is read

- **Profile is server-rendered.** A GET of `/profile` with the cookie returns HTML
  whose React flight payload (`self.__next_f.push([1,"..."])` scripts) contains
  `candidateData` with the full candidate object (identity, education,
  experiences, certificates, achievements, projects, files, candidateFiles).
- The server parses those flight chunks, unescapes the JS string literals,
  finds the balanced JSON object after `candidateData`, and returns stable
  sections. Verified live: candidate id `02bfa65f-…`, name, email, phone, all
  six sections present.
- The client bundle exposes only three API paths to `candidate-api.talents2germany.de`:
  `POST /v1/portfolio/store`, `POST /v1/upload/cv`, `POST /v1/upload/profile-picture`.
  Reads do NOT call them from the browser (they are inside the Next.js server).

## 4. Writes — not automatable here

- Saving a profile section (Education/Experience/Certificate/Achievement/Project)
  is a **Next.js Server Action**: a POST to `/profile` with header
  `Next-Action: <hash>` and a React-flight body (`Content-Type: text/plain`).
  Verified by network capture on 2026-11-24. Copying that payload format is not
  stable, so write tools are **not** implemented.
- The site has a one-day date-serialization quirk: picking the 1st of a month
  stores the last day of the previous month. Verified while filling Experience.

## 5. Jobs — currently unavailable

- The **Active Placement** sidebar button is `disabled` on this account
  (verified 2026-11-25), so job search/apply is not exposed. Likely admin-gated
  or requires a "Preparation Journey" step. No `search_jobs`/`apply_job` tools
  exist until it unlocks.

## 6. Limits / surprises

- `GET /v1/candidates/{id}` on the API host returns HTTP 500 (`Unknown column
  'external_id'`) — a site bug; do not depend on it.
- Flight parsing is resilient to chunk boundaries (all chunks are joined before
  parsing) but will break if the site stops passing `candidateData` to the page.
  Then re-do section 3 and update `src/domain/parse.ts`.
