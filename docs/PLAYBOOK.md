# Playbook: building and maintaining job-site MCP servers

This is the working method for this workspace. Follow the sections in order
when you add a server for a new platform, and come back to sections 9 to 12
every session. Every rule here exists because breaking it caused a real problem.

Read `AGENTS.md` and `docs\HANDOFF.md` first. If anything here seems to conflict
with `AGENTS.md`, `AGENTS.md` wins.

Contents: 1 Setup · 2 Before any code · 3 Learn the site · 4 Sessions and
secrets · 5 Create the server · 6 Design the tools · 7 Profile editing ·
8 Applying, external sites, cover letters, CVs · 9 Tests · 10 Register ·
11 Keep servers current · 12 Asking the human · 13 Where files go · 14 Finish

---

## 1. Setup: what must be installed

Check before working; install only what is missing.

| Need | Check | If missing |
|---|---|---|
| Node.js 20 or newer | `node -v` | install the current LTS from nodejs.org |
| Dependencies | `node_modules` exists at the workspace root | `npm install` in `C:\Projects\job-hunt` (root only) |
| Google Chrome | the controller prints an error if absent | install Chrome, or set `CHROME_PATH` |
| Built servers | `npm run doctor` shows every build ok | `npm run build` |
| Controlled browser | `npm run doctor` shows it running | `npm run browser` (leave that window open) |

Rules:

- Do not install anything globally and do not add a dependency unless the core
  or an existing server cannot do the job. The stack is fixed: TypeScript,
  `@modelcontextprotocol/sdk`, `zod`, `cheerio` (HTML only), Node's built-in
  `fetch`. Playwright is used only by `tools\browser`.
- Do not add Python, another browser driver, a database or a scraping service.
- Exploration tools you already have: `curl`, small Node scripts in the system
  temp folder, `npm run call` to call one tool, and the browser controller's
  HTTP routes (`tools\browser\README.md`).

## 2. Before you write any code

Tell the human, in plain sentences:

1. Which site, and what the server should do there (search, read, apply,
   messages, profile).
2. Whether a server for this site already exists (`servers.json`). If it does,
   extend it. Never create a second server for one site.
3. How the site logs in (section 3 shows how to find out).
4. Whether you have a working session. If not, stop and ask the human to sign
   in (section 12). You cannot build what you cannot test.

## 3. Learn the site before designing tools

Never guess how a site behaves and never write a parser from memory. Look.

### 3.1 Find out how login works

| What you see | Login type | How the server authenticates |
|---|---|---|
| Public pages give everything | none | plain requests |
| A session cookie (`PHPSESSID`, `sessionid`, ...) and plain requests with it return the signed-in page | cookies | cookie jar in `sessions\<portal>-cookies.json` (freelancermap, tanitjobs, keejob) |
| Requests are blocked by a bot check ("Just a moment", "Verify you are human") | browser | controlled browser; the human passes the check (bayt, indeed, emploitunisie) |
| The exported cookies are analytics only and the app is a single-page app | token in the page | call the site's API from inside the signed-in page (careeros) |

To test the cookie route: send one request with only the candidate cookies to a
page that needs login and look for the user's name or id in the response.

### 3.2 Find the data, most stable source first

1. **The site's own JSON API.** Two ways to find it:
   - Open a signed-in page in the controlled browser and list what it called:
     `performance.getEntriesByType("resource").map(e => e.name)` through the
     controller's `/eval` route.
   - Download the page's JavaScript bundles and search for `"/api/`,
     `fetch(`, `.post(`, `.put(`. If the site loads code in chunks, the chunk
     list is in the runtime file (search it for `.u=`).
2. **JSON embedded in the page**: `<script type="application/json">`,
   `__NEXT_DATA__`, JSON-LD, React component props.
3. **HTML**, only when nothing else exists (use `cheerio`).

### 3.3 For every write, copy the site's own request

Find the code the site runs when a person clicks the button, and copy the
method, URL, field names, encoding (JSON or multipart) and required headers
exactly. If you cannot find it, that write is not ready to be built: say so and
put it in `docs\ROADMAP.md`.

### 3.4 Find the limits

Page size, rate limits, monthly quotas, required fields, maximum lengths, and
what the free plan cannot do.

### 3.5 Write down what you verified, as you go

`servers\<site>\docs\01-flow.md`: session, routes, parameters, payloads,
success markers, limits, surprises. Mark each item **verified live on <date>**
or **read from site code, not yet called**. Other agents trust this file.

### 3.6 Traps already met here

- A session can look valid and be dead. Decide "logged in" from a positive
  signal (the user's id or name), never from "no error".
- A login page returns HTTP 200. Check the final URL and the content.
- Some sites rotate the session cookie on every response. Save the new value
  at once, or the next run is logged out.
- A parameter that is ignored still returns results. Compare totals with and
  without it before trusting a filter name; values can be case-sensitive.
- The public API host in the code may not be the one the app uses. Trust what
  the page actually called.
- Field names lie (`linkedin_url` that holds the employer's apply link). Look
  at real values.
- Files synced by OneDrive are reparse points: `Dirent.isFile()` is false. Use
  `fs.statSync(path).isFile()`.
- Files written by PowerShell often start with a byte-order mark, which breaks
  `JSON.parse`. Write UTF-8 without BOM.
- Shell heredocs and `sed` halve backslashes, and Git Bash rewrites arguments
  that start with `/`. Write code files with a file tool, never by echoing
  source through a shell.
- Killing the controlled Chrome loses session-only logins. Never stop it
  without telling the human they will have to sign in again.

## 4. Sessions and secrets

- Cookie jar: `sessions\<portal>-cookies.json`, an array of
  `{name, value, domain, path}`; path from `cookieFile("<portal>")`; load with
  `loadCookieJar`. If the human pastes cookies in chat, save only that file,
  fix domains mangled by Markdown, and never repeat the values.
- Send only the cookies that authenticate. Never send the session to another
  host: check the URL's origin before every request.
- Token-in-page sites: use `createBrowserClient()` from the core and run
  `fetch` inside the page with `client.evaluate(...)`. The script may use the
  token; it must never return it. Drop any token the API puts in a response.
- After the controlled Chrome restarts, call
  `restoreBrowserSession(client, cookieFile("<portal>"))` once, re-check, and
  if still signed out raise `SESSION_EXPIRED` saying what the human must do.
- **Check whether the login cookie rotates before you test with it.** Call a
  harmless endpoint once and look at `Set-Cookie`. If the site replaces the
  login cookie (a short-lived access token plus a single-use refresh cookie is
  common), a copy in a file dies after one use. Then do not keep the cookie in a
  file: run every account call inside the signed-in controlled browser so the
  browser keeps its own cookie current (see `servers\tunisiefreelance`). If you
  must probe with a pasted login, write the replacement cookie back in the same
  step, or ask the human for a fresh login first.
- Never print a cookie value, token or password, and never put one in a doc,
  test, log line, error message or commit.
- Never type a password, never create an account, never solve a CAPTCHA or
  enter an emailed code. The human does those in the controlled browser.
- Passwords the human wants kept go in the DPAPI vault
  (`vault\credentials.dat`; how to read it is in `vault\credentials-README.txt`).
  An agent adds an entry only when the human asks and supplies the value.

## 5. Create the server

Copy the shape of the closest existing server:

- cookies + HTTP: `servers\freelancermap`
- token in the page: `servers\careeros`
- pages behind a bot check: `servers\bayt`

Folder name = the site's short name, lowercase with dashes.

```
servers\<site>\
  package.json        name "<site>-mcp"; same scripts as the other servers
  tsconfig.json       copy unchanged
  README.md           what it does, tools table, how to test
  docs\01-flow.md     verified site behaviour (section 3.5)
  src\config.ts       SITE, SERVER, LIMITS, routes, file locations from the core
  src\index.ts        McpServer + stdio transport + a --health flag
  src\client\         talking to the site
  src\domain\         pure parsing and mapping: no network, no files
  src\tools\          tool registration only: no logic
  src\util\errors.ts  re-export of the core error contract (copy unchanged)
  test\unit.mjs       offline tests of src\domain
  test\smoke.mjs      live, read-only test over stdio
```

Code rules:

- **Paths** only from the core (`paths`, `receiptDir`, `cookieFile`,
  `stateFile`, `envPath`). A string starting with `C:\` in `src\` is a bug.
- **Shared behaviour** from the core: receipts (`writeReceipt`,
  `findReceiptsForJob`), tracker (`appendApplicationRow`), sessions, rate
  limiting (`RateLimiter`, `withRetry`), text (`htmlToText`, `truncate`),
  dates, the browser client (`createBrowserClient`) and the form driver
  (`runManualApply`). If two servers need the same thing, it goes in the core.
- **Errors**: `AppError(code, message, details)` with a code from the core
  list. The message says what happened and what to do next.
- **Parsing lives in `src\domain`** and takes plain data, so it can be tested
  offline.
- **Be polite**: one request at a time with a gap, a timeout on every request,
  retries only for reads. **Writes are never retried**: a retried POST can
  apply twice.
- **One browser tab**: browser-driven servers share one Chrome tab. Navigate to
  your site's page at the start of each call; never assume where the tab is.

## 6. Design the tools

Use the names the other servers use, so an agent can move between sites:

| Purpose | Name |
|---|---|
| Session, account, quota | `get_site_info`, `get_account` |
| Search | `search_jobs` (or `search_projects`) |
| One posting in full | `get_job` (or `get_project`) |
| Preview an application | `get_apply_form`, or `dry_run` on the apply tool |
| Submit an application | `apply_job` (or `apply_project`) |
| Applications sent | `list_applications` |
| Saved postings | `save_job`, `list_saved_jobs` |
| Messages | `list_messages`, `get_message`, `reply_message` |
| Profile | `get_profile`, `update_profile` |
| Documents on the site | `list_documents`, `upload_document`, `set_main_cv` |

For every tool:

- `title`: a short phrase. `description`: what it returns and when to use it.
- Every input has `.describe()` with an example and the default.
- `annotations`: `readOnlyHint: true` for reads; for writes
  `readOnlyHint: false` and an honest `idempotentHint`.
- Output is stable JSON: `ok: true`, snake_case keys, `null` for unknown
  (never an empty string or an invented value), ISO dates, absolute URLs,
  totals and paging on lists. Truncate long text. Do not dump raw payloads.

### Every tool that sends or changes something

1. **Dry run by default.** `dry_run` defaults to true and returns exactly what
   would be sent and to whom. Only `dry_run: false` acts. (Tools that only move
   a card on the user's own tracker may skip this.)
2. **Check first**: signed in; posting open; not already applied on the site;
   no existing receipt; quota left; required answers present. Each failure has
   its own error code (`ALREADY_APPLIED`, `JOB_CLOSED`, `MISSING_ANSWERS`,
   `SESSION_EXPIRED`, `UNSUPPORTED`).
3. **Never guess an answer.** Return the open questions and stop.
4. **Prove it worked.** Read the site again and confirm the new state. HTTP 200
   is not proof. If it is not confirmed, raise `APPLICATION_REJECTED` and
   record nothing.
5. **Record it.** On confirmed success: `writeReceipt` and
   `appendApplicationRow`; return both paths.
6. **Use the account's own email and phone** from the site. No free-text email
   override: a typo sends the recruiter's reply to a stranger.

## 7. Profile editing tools

Profiles are what recruiters see, and a bad write is hard to notice. So:

1. `get_profile` returns the profile in sections, plus the exact set of fields
   `update_profile` can change and the allowed values for choice fields.
2. `update_profile` takes only named fields from that set. No free-form
   "set anything" tool.
3. **Read, change, write, read again.** Load the current value, apply the
   change, send the full form the site expects (many sites blank every field
   you leave out), then re-read and compare. Report what changed, field by
   field: `{field, before, after}`.
4. Never blank a field unless the human asked for exactly that.
5. Dry run by default; the dry run shows the before/after list.
6. Values come from the hub's `get_profile`, the CV and the documents. If the
   site asks for something not in them (salary expectation, availability date,
   notice period), ask the human, then offer to add the answer to
   `profile\applicant-profile.md` so it is not asked twice.
7. Keep the profile consistent across sites: same title, same dates, same
   degree wording as the CV. If two sources disagree, ask which is right.
8. CV upload: upload the right file (section 8.4), then confirm the site holds
   the same file by name and size or hash when the site exposes it.

## 8. Applying, external sites, cover letters and CVs

### 8.1 Decide what kind of application it is

Read the posting and classify it before doing anything:

| Kind | How to recognise it | What to do |
|---|---|---|
| In-site | the site has its own form or one-click apply | the server's apply tool (dry run, approval, submit, confirm, receipt) |
| External form | the Apply button opens another domain | return `EXTERNAL_APPLICATION` with the URL; the agent uses the hub's `external_apply` |
| Email | the posting gives an address | draft, human approves, send with their mail tool, hub `record_application` (`channel: "email"`) |
| Account needed elsewhere | the employer site wants sign-up, a CAPTCHA or an emailed code | hand over to the human in the controlled browser, then `record_application` |
| Paper or in person | deposit a file, send by post | tell the human the checklist and deadline; add it to the tracker as planned |

### 8.2 External forms with `external_apply`

1. Hub `find_application` (company + title + URL): stop if already applied.
2. `external_apply` with `dry_run` (the default). It opens the page in the
   visible browser, fills what it can from `answers`, uploads the CV and stops
   before the final button.
3. If it returns `needs_answers`: get each answer from the hub's `get_profile`
   or from the human, never by guessing, and call again with
   `answers: [{question_contains, answer}]`.
4. Show the human the filled form (it is on their screen) and the answers.
5. After approval, `dry_run: false`. It submits, reads the confirmation, writes
   the receipt and the tracker row.
6. If the source site has a tracker (CareerOS `mark_applied`, a portal's saved
   list), update it.
7. If the form cannot be driven (unusual widgets, file-only portals), stop,
   tell the human which step is theirs, and record the application afterwards.

**When the driver reports "No forward button was found"**, the page uses a link or a
custom control instead of a `<button>`. Do not give up and do not edit the site's
page. Drive the controlled browser by hand with its HTTP routes
(`tools\browser\README.md`: `/screenshot`, `/eval`, `/click`, `/fill`, `/select`,
`/setFiles`) in this order, looking at a screenshot between steps:

1. `/screenshot` and read it: what is the page asking for?
2. `/eval` a script listing the visible inputs, selects, buttons and links with
   their ids and texts.
3. Fill by id (`/fill`, `/select`), upload the CV with `/setFiles` on the file
   input (the CV paths are in section 8.4).
4. Click the forward control. Repeat from 1.
5. Stop and ask the human at: a CAPTCHA, a password or emailed code, "right to
   work", salary, notice period, or any question the profile (section 12 of
   `applicant-profile.md`) does not answer. Take "continue as a guest" over signing in.
6. After submitting, read the confirmation page, then write the receipt with the
   hub's `record_application`.
7. Then teach the driver: add the missing link text to `packages\core\lib\form.js`
   with a test in `packages\core\test\form.test.mjs`, and describe the site in
   `docs\LEARNINGS.md` so the next AI does not repeat the manual work.

A portal server must never try to submit a form on another domain itself, and
must never send its own session cookies there.

### 8.3 Cover letters

A server never writes text. The agent does:

1. Hub `get_cover_letter_context` with the company, title and full description.
2. Write from those facts only. 150 to 250 words, the posting's language, the
   two or three requirements that matter answered with real projects.
3. Show it to the human. Change what they ask.
4. Hub `save_cover_letter`, then pass the text to the apply tool. The receipt
   keeps the letter.

Never state a skill, employer, date, degree or number that is not in the
profile or the CV. If the role needs something the candidate lacks, say less,
not more.

### 8.4 CVs and documents

| File | Where | Use |
|---|---|---|
| English CV (PDF) | `Documents\Projects\MY CV\current\` (`paths.cvEnglish`) | international sites, English postings |
| French CV (PDF) | same folder (`paths.cvFrench`) | Tunisian and French-language postings |
| Compact CV (PDF, DOCX) | `work applications\cv\` (`paths.cvCompact`) | email applications |
| Photo | `Documents\Projects\MY CV\assets\profile-photo.JPG` | profile pictures |
| Diplomas, transcripts, ID, certificates | `Documents\Education and Diplomas\` | forms that ask for them |
| Approved cover letters | `work applications\cover-letters\` | reuse and attachments |

- Find any file with the hub's `list_documents` (kind, description, absolute
  path). Do not search the disk and do not guess file names.
- Never edit, rename, move or regenerate a CV or a document. A new CV version
  is made by the human in the `MY CV` project and lands in `current\` under the
  same file name.
- A new document goes in `Education and Diplomas`, and gets an entry in
  `work applications\profile\documents.json` so `list_documents` describes it.
- Upload identity documents only to the portal the human named, only when its
  form requires them.

## 9. Tests

- `test\unit.mjs`: offline, against `dist\`. Small synthetic data shaped like
  the real thing, with the failure cases (signed out, closed, already applied,
  layout changed). Point file locations at a temp folder through the
  `<SITE>_*` variables. No real personal data, cookies or receipts in a test.
- `test\smoke.mjs`: starts the built server over stdio and calls the real
  site. Read-only: write tools only as dry runs. It asserts the session is
  really signed in and that no token appears in any output.
- A real submission is run once, with the human watching, on a posting they
  chose. Then mark it verified in `docs\01-flow.md` and remove it from
  `docs\ROADMAP.md`.
- Never weaken or delete a test to make it pass. If a test is wrong, say why
  in the change.

## 10. Register and verify

1. Add the server to `servers.json` (key, dir, site, auth, portal,
   requiredCookies, writes, timeout, purpose). Edit it with a JSON-aware tool.
2. `npm install` at the root, `npm run check -- <key>`,
   `npm run check:live -- <key>`.
3. `npm run config` to regenerate client configs. Never edit them by hand.
4. `npm run doctor`: the new server's build and session are ok.
5. Add the server to the table in `AGENTS.md`; list anything unverified in
   `docs\ROADMAP.md`; add an entry to `docs\LEARNINGS.md`.
6. Tell the human to restart their MCP client so it loads the new server.

## 11. Keep servers current

Sites change without notice. Maintenance is part of every session.

**At the start of a session**: `npm run doctor`. Before a session that will
apply to jobs, or once a week: `npm run check:live`.

**When something fails, find which kind of failure it is before changing code:**

| Symptom | Likely cause | Action |
|---|---|---|
| `SESSION_EXPIRED`, signed-out pages | login expired, Chrome restarted | ask the human to sign in or export cookies; no code change |
| "Just a moment", "Verify you are human" | bot check | ask the human to pass it in the controlled browser |
| `PARSE_FAILED`, empty results where there should be some | the site changed its page or API | re-do section 3 for that page, fix `src\domain`, add a unit test with the new shape |
| 404 or 405 on an endpoint that worked | route or method changed | find the new call in the site's code (3.2), update `config.ts` and `01-flow.md` |
| A write returns ok but the site shows nothing | payload changed or a new required field | re-read the site's own request (3.3); never "fix" it by removing the confirmation step |
| 429, sudden blocks | too many requests | slow down (`minGapMs`), stop for the session, tell the human |

**After every fix or discovery, in the same change:**

1. Update `servers\<site>\docs\01-flow.md` (what is true now, with the date).
2. Add an entry to `docs\LEARNINGS.md` (format below).
3. If the lesson applies to more than one site, add it to section 3.6 of this
   playbook. If it is a rule everyone must follow, propose it for `AGENTS.md`
   to the human rather than adding it yourself.
4. Bump the server's `version` in `package.json` and `src\config.ts` when its
   tools or outputs change.
5. `npm run check`, then `npm run check:live -- <key>`.

`docs\LEARNINGS.md` entry format:

```
## 2026-11-15 · careeros · search filter names
What happened: `work_modes=remote` returned 0 results.
Cause: the value is case-sensitive (`Remote`).
Fix: enum in config.ts; unit test for the query string.
Applies to: any site with enum filters — compare totals before trusting a value.
```

Write facts, not a diary. Do not record what you did hour by hour, and never
record a secret.

## 12. Asking the human

Ask when the answer changes what you do and you cannot find it yourself.
Otherwise decide, and say what you decided.

**Always ask before:** sending anything in their name (application, message,
email); spending a limited quota; changing what recruiters see on a profile;
giving a salary, a start date, a notice period or any fact not in the profile;
uploading an identity document; deleting or moving their files; stopping the
controlled browser.

**Never ask for:** a password or a one-time code in chat (they type it in the
browser); a cookie when the site does not use one; permission for something
`AGENTS.md` already allows (reading, searching, dry runs, building, testing).

**Decide yourself:** which tool to use, file and function names, test design,
which CV fits a posting's language, how to phrase an error.

**How to ask:**

- One question at a time, the most important first. Not a list of ten.
- Say what you found, what you need, and what you recommend:
  "Bayt is signed out because Chrome was restarted. Please sign in at
  bayt.com in the controlled browser window; tell me when done."
- Offer the two or three realistic choices when there is a choice.
- Say what you will do meanwhile, and keep working on what does not depend on
  the answer.
- When they answer something reusable (expected salary, earliest start date),
  offer to store it in `profile\applicant-profile.md`.

**When asking for a sign-in:** name the site and the exact address, say it is
in the controlled Chrome window, and wait. Then verify with the server's
`get_site_info` before continuing.

**When reporting:** what works and was tested live; what was built but not
sent for real; what is waiting on them. Short sentences. No claim you did not
check.

## 13. Where files go

| Kind of file | Location |
|---|---|
| Server code, tests, site notes | `servers\<site>\` |
| Code used by more than one server | `packages\core\lib\` (+ `index.js`, `index.d.ts`) |
| Workspace scripts | `scripts\` (only if every server benefits) |
| Rules, playbook, roadmap, learnings, handoff | `AGENTS.md`, `docs\` |
| Site research too big for `01-flow.md` | `docs\research\` |
| Generated client configs | `.mcp.json`, `opencode.json`, `kilo.json`, `.agents\mcp.json`, `mcp\` (never by hand) |
| Receipts | `work applications\receipts\<portal>\` (written by tools) |
| Tracker | `work applications\tracker.md` (auto table by tools; hand sections by the human or on request) |
| Sessions | `work applications\sessions\<portal>-cookies.json` |
| Server caches | `work applications\state\` via `stateFile()` |
| Cover letters | `work applications\cover-letters\` via `save_cover_letter` |
| Screenshots from the controller | `tools\browser\screenshots\` (gitignored) |
| Exploration downloads, one-off scripts | system temp folder; delete when done |

Never: a new folder at the workspace root, a second copy of a server, a
"v2"/"new"/"backup" file next to the original, a notes or TODO file outside
`docs\`, personal data inside the repository.

## 14. Finishing

Before saying the work is done:

- [ ] `docs\01-flow.md` states only verified behaviour, with dates
- [ ] no path, cookie, token, password or personal number in `src\`, `test\` or docs
- [ ] every sending tool: dry run default, checks, confirmation, receipt, tracker
- [ ] profile tools: field list, before/after, re-read after write
- [ ] `npm run check` passes for the whole workspace; live smoke run for the server
- [ ] `servers.json`, the `AGENTS.md` table and client configs are updated
- [ ] `docs\LEARNINGS.md` and `docs\ROADMAP.md` are updated; `docs\HANDOFF.md` if the state changed
- [ ] nothing new at the workspace root, no stray scripts, temp files deleted
- [ ] the human was told what works, what is unverified and what they must do
