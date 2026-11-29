# Emploi Tunisie MCP

MCP server for [emploitunisie.com](https://www.emploitunisie.com): job search, offer and recruiter
details, and real applications through the site's express form.

The portal sits behind Cloudflare and renders with Drupal, so every read and write goes through the
shared controlled Chrome session (`http://127.0.0.1:7788`). The MCP never stores passwords.

## Tools

| Tool | Kind | What it does |
|---|---|---|
| `get_site_info` | read | Site, login state, browser URL, cookie file, receipt dir |
| `get_api_info` | read | Route map and form-flow notes |
| `get_session` | read | Signed-in state plus remediation for an expired session |
| `get_profile` | read | The profile fields used to fill forms |
| `list_applications` | read | Offers linked from the signed-in candidate area (needs login) |
| `search_jobs` | read | Keyword search; normalized cards with company, region, contract, experience, education, skills, date |
| `find_jobs_to_apply` | read | Search **minus** offers the site says this candidate already applied to |
| `get_job` | read | Full offer: description, company, region, contract, experience, education, dates, apply URL |
| `get_company` | read | Recruiter profile and its open offers |
| `get_apply_form` | read | Real express-form fields, required flags, options, login/closed/already-applied state |
| `preview_application` | fill-only | Fills step 1, uploads the CV, reports missing answers; **never submits** |
| `apply_job` | write | Submits with `confirm: true`; writes a receipt and one tracker row |

## Application flow (verified on live offers)

1. `GET /offre-emploi-tunisie/<slug>-<id>` renders the offer and the express form
   (`#emacandidature-express-application-multistep`).
2. The form is `multipart/form-data` and posts to the offer URL. Step 1 collects civilité, prénom,
   nom, email, téléphone, CV and the CGU checkbox; the site's step 2 collects date de naissance,
   métier, niveau d'études and niveau d'expérience.
3. The CV must be uploaded with the widget's hidden **"Visualiser"** control. Filling the file input
   alone is not enough: the AJAX post drops it and the site answers with
   *"Seuls les fichiers se terminant par les extensions suivantes sont autorisés : doc docx pdf."*
4. The **first "Suivant" POST creates the application**. A dry run therefore stops before any
   forward button; `preview_application` only fills and attaches.
5. Duplicate guard: `POST /application/check/mail/` with the profile email and the job nid. A
   non-empty answer means the candidate already applied; the server then disables its own submit
   button, so this check runs before every write.

## Telephones and selects

The phone field uses intl-tel-input: values must be typed with real keystrokes (no direct assignment)
or the submit stays disabled. Selects are matched by option label (`Mr`, `Bac+5 et plus`,
`Informatique, nouvelles technologies`, `Débutant < 2 ans`).

## Configuration

| Variable | Default |
|---|---|
| `EMPLOITUNISIE_BROWSER_URL` | `http://127.0.0.1:7788` |
| `EMPLOITUNISIE_BROWSER_TOKEN_FILE` | `<workspace>\tools\browser\.token` |
| `EMPLOITUNISIE_COOKIE_FILE` | `...\work applications\sessions\emploitunisie-cookies.json` |
| `EMPLOITUNISIE_RECEIPT_DIR` | `...\work applications\receipts\emploitunisie` |
| `EMPLOITUNISIE_TRACKER_FILE` | `...\applications\tracker.md` |
| `EMPLOITUNISIE_PROFILE_FILE` | `...\applications\applicant-profile.md` |
| `EMPLOITUNISIE_CV_FILE` | `...\MY CV\current\CV - English.pdf` |
| `EMPLOITUNISIE_JOB_INDEX` | `.\data\job-index.json` |

Numeric ids have no URL route on the site, so ids seen during a search are cached in
`data/job-index.json`; pass a full URL if an id is unknown.

## Session

Cookies live only in the cookie jar above. If Cloudflare shows *"Verify you are human"* or the
candidate area redirects to `/login`, sign in once in the controlled browser, then re-run the tool.
`get_session` returns the exact remediation text and the browser URL.

## Development

```bash
npm install
npm run build
node dist/index.js --health
```

Receipts: JSON + TXT per submission under `work applications\receipts\emploitunisie`, with a tracker
row appended to `applications\tracker.md`.
