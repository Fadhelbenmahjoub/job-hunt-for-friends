# Emploi Tunisie — verified flow

Verified: 2026-11-15 (live offers, controlled Chrome)

Site: `https://www.emploitunisie.com` (Drupal 9, server-rendered, Cloudflare in front).

## Access

Plain `fetch` answers `403` with a *"Just a moment..."* page, so **every** request goes through the
shared controlled browser (`http://127.0.0.1:7788`). The MCP never signs in on its own: it reuses the
browser profile, and cookies are only exported to
`C:\Users\<you>\Documents\work applications\sessions\emploitunisie-cookies.json`.

The JS challenge usually clears on its own in ~6 s after navigation. If the title stays
`Just a moment...` / `Verify you are human`, a human must solve it once in the controlled browser;
the client then throws `SESSION_EXPIRED` with the current URL instead of retrying forever.

## Search

`GET /recherche-jobs-tunisie/<query>?page=<n>`

- The path segment is **encoded exactly once**: `encodeURIComponent(query)`.
  It was double-encoded until 2026-11-19, which returned an empty page for any
  accented or multi-word keyword ("développeur" → 0, `d%C3%A9veloppeur` → 11).
  Double encoding is only observable on non-ASCII characters, which is why the
  bug survived so long: plain ASCII words encode identically once or twice.
- The match is exact on the accented spelling: `developpeur` finds nothing,
  `développeur` finds the offers.
- `GET /recherche-jobs-tunisie?keys=<q>` also renders, but the path form is the one that is stable.
- Total is in the page text: `N Offres d'emploi trouvées`.
- Cards are `div.card-job[data-href]`:

| Part | Selector |
|---|---|
| Title + URL | `h3 a[href]` (id = trailing number) |
| Company | `a.company-name` |
| Summary | `.card-job-description p` |
| Region / contract / experience / education / skills | `ul li` as `Label : value` |
| Date | `time[datetime]` |

Duplicate ids are collapsed by the parser.

## Job detail

`GET /offre-emploi-tunisie/<slug>-<id>`

- Numeric ids have no route and there is no sitemap, so ids are resolved through a local index
  (`data/job-index.json`) filled by searches and job reads. Pass a URL when an id is unknown.
- The page carries a schema.org `JobPosting` JSON-LD block. The JSON is **slightly invalid**
  (trailing commas, raw HTML/newlines inside `description`), so the parser sanitises and retries
  before falling back to DOM fields.
- Summary block `div.card-block-summary ul` exposes sector, region, experience, education,
  contract as icon list items.
- Deadline/closed: `validThrough` in the past, or the page text
  *"Cette offre n'accepte plus de candidatures"* → `closed: true`.
- Apply URL is the offer URL plus `#form-express-application`.

## Recruiter page

`GET /recruteur/<id>` — `h1` name, `Secteur d'activité : ...` line (read from a single leaf block so
the value does not run into the description), description in `.card-block-content`, and the same
`div.card-job` cards for its open offers.

## Express form

`#emacandidature-express-application-multistep`, `method="post"`, `enctype="multipart/form-data"`,
`action` = the offer URL, hidden `job_nid`.

Step 1: `date_naissance_hidden[date]`, `field_candidat_civilite` (select, `179` = Mr, `180` = Mme),
`field_candidat_prenom`, `field_candidat_nom`, `email`, `field_candidat_telephone`,
`files[field_candidature_resume_und_0]`, `body` (cover letter), `cgu`.

Step 2 (only for some offers): `date_naissance_hidden[date]`, `field_candidat_metier`
(`Informatique, nouvelles technologies`), `field_niveau_etude` (`Bac+5 et plus`),
`field_candidat_exp_level` (`Débutant < 2 ans`). The last button is `Je postule` (`#edit-next`
can say `Suivant` on step 1).

### Two traps that caused real mis-submissions

1. **The first `Suivant` POST creates the application.** There is no read-only review page, so a dry
   run must never click a forward button. `apply_job({ dryRun: true })` is therefore a fill-only
   preview (`previewApplication`): fill step 1, attach the CV, report missing answers, stop.
2. **The CV only attaches through the managed-file widget.** Assigning the file input is not enough:
   Drupal's `files[...]` AJAX then drops the file-less submission and the site answers
   *"Seuls les fichiers se terminant par les extensions suivantes sont autorisés : doc docx pdf."*
   The working sequence is: playwright `setInputFiles`, then dispatch
   `mousedown` + `mouseup` + `click` on the hidden `input[name$="_upload_button"]` (the
   "Visualiser" control), then poll `input[name*="[fid]"]` until it is non-`"0"`. Verified: this
   only uploads the file (`fid` e.g. `486302`) and does **not** create the application.

Phone input uses intl-tel-input: it must be typed with real keystrokes (`POST /type`), not assigned,
or the submit stays disabled. Selects are matched by option label and committed by `value`.

## Duplicate guard

`POST /application/check/mail/` with `{ email, nid }` is the authoritative check. A non-empty answer
means the candidate already applied:

> Vous avez déjà envoyé une candidature pour cette offre d'emploi

The server then also disables the form's submit button (`form-button-disabled`). `checkApplied`
batches ids on one page load with `Promise.all`, which is how `find_jobs_to_apply` filters.

## Receipts

Each successful submission writes
`C:\Users\<you>\Documents\work applications\receipts\emploitunisie\<ts>-submitted-<id>-<company>.json|.txt`
and appends one row to `applications\tracker.md` under
`## Auto-recorded applications (MCP)`.

## Open items

- Login cookie was rejected by the server (the site re-issued an anonymous session), so
  `list_applications` / pre-filled profile reads need one manual sign-in in the controlled browser.
- `readProfileFacts` city extraction picks the Arabic address line; map it to `Sousse`.
