# TunisieJob MCP

Authenticated MCP server for **https://tunisiejob.tn**: a Tunisian job board (Django) that mixes
its own offers (in-site apply form) with offers aggregated from TanitJobs, Keejob and other portals
(external apply).

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Session status, open-offer count, internal vs aggregated split, application count |
| `get_api_info` | Routes, offer sources, apply flow and safety limits |
| `search_jobs` | Keyword/location/contract/sector search, `internal_only` filter, pagination |
| `get_job` | Full `JobPosting` data, facts, expiry, applied state, apply URL |
| `get_apply_form` | Applicant identity from the profile, CSRF presence, cover-letter field (never submits) |
| `apply_job` | Submit a real in-site application with a tailored cover letter |
| `get_profile` | Candidate profile, completion score, skills, experiences, education, certificates |
| `update_profile` | Save profile fields/skills/experiences/education/certificates (whole-form POST) |
| `get_profile_options` | Governorates, localities, availability values, accepted degrees |
| `search_skills` | Search the ~17 800-entry skill vocabulary used by the profile |
| `list_applications` | Applications sent from this account with status and dates |
| `get_account` | Profile + applications + session state in one call |

## Authentication

Session cookies live in:

```text
C:\Users\<you>\Documents\work applications\sessions\tunisiejob-cookies.json
```

Expected format:

```json
[
  { "name": "csrftoken", "value": "..." },
  { "name": "sessionid", "value": "..." },
  { "name": "messages", "value": "..." }
]
```

Override with `TUNISIEJOB_COOKIE_FILE`. When the session expires the MCP raises
`SESSION_EXPIRED`; log in again in the browser and re-export the jar.

Django rotates `sessionid` on **every** response, so the client writes the jar back after each
request. A stale file means the next process starts signed out.

## Internal vs aggregated offers

- **Internal** (`/jobs/<24-hex-id>/`, card class `tj-carte-interne`): hosted by TunisieJob's own HR
  platform. The MCP can apply with `apply_job`.
- **External** (`/jobs/external/<source>/<source-id>/<slug>/`): aggregated from
  tanitjobs.com, keejob.com, etc. The CTA (`a.tjo-postuler`) leaves for the source site — apply with
  the TanitJobs or Keejob MCP instead. Some expose a `mailto:` for email applications.

Search cards carry `data-title`, `data-company`, `data-location`, `data-contract`, `data-date`,
`data-industry`, `data-description`, `data-source` and `data-internal`.

## Apply flow

1. `get_job` verifies the offer is internal, open (JSON-LD `validThrough`) and not already applied.
2. The MCP also refuses when a receipt already exists for that job id.
3. `get_apply_form` reads the CSRF token and the applicant block (name, email, phone, experience).
4. `apply_job` posts `csrfmiddlewaretoken` + `cover_letter` to `/jobs/<id>/apply/`.
5. The recruiter receives the **CV generated from the candidate profile**, so keep the profile at
   100 % before applying. There is no CV upload on TunisieJob.
6. On success the MCP writes JSON + TXT receipts to:

```text
C:\Users\<you>\Documents\work applications\receipts\tunisiejob
```

and appends a row to the shared tracker (`applications/tracker.md`).

Applications are irreversible and cannot be edited afterwards.

## Profile

The profile page is one form (`POST /profile/candidate/`); the MCP re-sends untouched sections from
the current page so a partial update never wipes data.

- Governorate/locality selects are filled by JavaScript from `/accounts/api/tunisia-locations/`.
  The saved locality only appears in the inline `const currentLocation = "..."`, which the parser
  reads; the governorate is resolved from that locality.
- Skills are stored as a JSON array in the hidden `skills` input (legacy comma strings are still
  accepted by the site). Use `search_skills` to find labels from the site's own vocabulary.
- Experiences use `exp_title_N` / `exp_company_N` / `exp_start_N` / `exp_end_N` / `exp_description_N`
  with `YYYY-MM` dates and an empty `exp_end_N` for a current role.
- Education uses `edu_degree_N` / `edu_school_N` / `edu_year_N` / `edu_field_N`; accepted degrees are
  Baccalauréat, BTS, Licence, Licence Professionnelle, Master, Master Professionnel, Ingénieur,
  Doctorat, Autre.
- Certificates use `cert_name_N` and appear in the generated CV.
- The site caches `/profile/candidate/` for a few seconds, so read-after-write adds a `?t=<epoch-ms>`
  cache-buster; without it a successful save would be reported as `changed: []`.

## Install

```powershell
cd "C:\Projects\job-hunt\servers\tunisiejob"
npm install
npm run build
node dist/index.js --health
```

## MCP config

```json
{
  "mcp": {
    "tunisiejob": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\tunisiejob\\dist\\index.js"],
      "enabled": true,
      "timeout": 60000
    }
  }
}
```

## Safety

- `apply_job` submits a **real** application; use `dry_run: true` to inspect the offer and form first.
- Only offers hosted by TunisieJob can be applied to; aggregated offers return
  `EXTERNAL_APPLICATION` with the source URL.
- Session cookies are read from the local file and never logged.
- Requests are throttled (2 concurrent, 250 ms gap, 2 retries on 429/5xx).
- The MCP never posts to unknown hosts and never bypasses Cloudflare/CAPTCHA.

## Verify

```powershell
npm run verify
```

Runs build, typecheck, unit tests (fixture parsers) and a live read-only MCP smoke test.
