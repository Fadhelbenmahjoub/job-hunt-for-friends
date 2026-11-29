# AGENTS.md — job-hunt workspace

Read this file before doing anything here. It is the only source of rules for
this workspace; `CLAUDE.md` and every other agent file just point to it.

**First run on a new PC?** Follow [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) first:
install, private data folder, the questions to ask the human
([docs/FIRST-RUN-QUESTIONS.md](docs/FIRST-RUN-QUESTIONS.md)) and site sign-ins. To support a new
job site, follow [docs/ADD-A-PLATFORM.md](docs/ADD-A-PLATFORM.md).

This workspace is <your name>'s job search: one MCP server per job site,
a hub server that ties them together, a shared core library and a browser the
human can watch.

## 1. Where things are

| What | Where |
|---|---|
| Code (this folder) | `C:\Projects\job-hunt` or wherever it was cloned (run `npm run config` after moving it) |
| Private data | `C:\Users\<you>\Documents\work applications` |
| Diplomas, ID scans, certificates | `C:\Users\<you>\Documents\Education and Diplomas` |
| Current CVs (French and English PDF) | `C:\Users\<you>\Documents\Projects\MY CV\current` |

```
C:\Projects\job-hunt
  AGENTS.md            this file
  servers.json         registry of every server (the only list; scripts read it)
  package.json         npm workspaces: one install, one node_modules
  packages\core        shared library (paths, receipts, tracker, sessions, browser client, form driver)
  servers\<site>       one MCP server per job site, plus servers\hub
  tools\browser        visible Chrome controller (Playwright) on 127.0.0.1:7788
  scripts              check.mjs, doctor.mjs, gen-mcp-config.mjs, mcp-call.mjs, scan-jobs.mjs
  mcp\                 generated client configs (never edit by hand)
  docs\GETTING-STARTED.md  first run on a new PC: install, data folder, sign-ins
  docs\FIRST-RUN-QUESTIONS.md  what to ask the human to fill the profile
  docs\ADD-A-PLATFORM.md     how to add a server for a new job site
  docs\templates\private-data  starting files for the private data folder
  docs\HANDOFF.md      current state, what to do next, how to ask
  docs\PROMPTS.md      ready-made prompts to give an AI for each kind of task
  docs\AGENT-MANUAL.md how to run the search: the loop, the browser, forms, APIs, letters, failure playbook
  docs\MASTERY.md      the training loop: nine gates, evidence ladder, drills, self-scoring, skill promotion
  docs\PLAYBOOK.md     how to write and maintain a server, step by step
  docs\SKILLS.md       how skills are written, indexed and revised
  docs\ROADMAP.md      what is unfinished or unverified
  docs\LEARNINGS.md    dated log of what was learned about sites and tools

C:\Users\<you>\Documents\work applications
  tracker.md           the application tracker (hand-written sections + auto table)
  profile\             applicant-profile.md, PERSONAL_INFO_AND_DOCS.md, documents.json
  cv\                  compact CV for email applications
  cover-letters\       approved cover letters
  receipts\<portal>\   JSON + TXT receipt per application; also email, direct, public-sector
  sessions\            <portal>-cookies.json
  state\               small caches a server owns
  vault\               credentials.dat (Windows DPAPI) + how to read it
```

Never hardcode any of these paths. Every path comes from
`packages/core/lib/paths.js` (`paths`, `receiptDir(portal)`, `cookieFile(portal)`,
`stateFile(name)`). Two environment variables move everything:
`JOB_HUNT_HOME` (code) and `JOB_HUNT_DATA` (private data).

## 2. Commands

Run from `C:\Projects\job-hunt`:

| Command | What it does |
|---|---|
| `npm install` | Install everything (once, at the root only) |
| `npm run build` | Build every server |
| `npm run check` | Build + typecheck + offline unit tests for every server |
| `npm run check:live` | Same, plus read-only smoke tests against the live sites |
| `npm run check:auth` | Login matrix: every authenticated server is asked who it is (browser servers one at a time) |
| `npm run check:skills` | Validate every `.agents\skills\<name>\SKILL.md` (frontmatter, sections, index) |
| `npm run check -- keejob` | Only the named server |
| `npm run doctor` | Health report: data files, CVs, session files, builds, browser |
| `npm run sweep -- <server>` | Read-only sweep of one job board: ~30 keywords x 2 pages, minus jobs already applied to (by receipt id). Prints compact lines to screen. Never applies |
| `npm run browser` | Start the visible Chrome controller |
| `npm run session -- <portal>` | Save the controlled browser's login for a cookie-based site to its jar |
| `npm run config` | Regenerate every client config from `servers.json`: `.mcp.json` (Claude Code), `opencode.json`, `kilo.json`, `.agents\mcp.json` (Freebuff / Codebuff), `mcp\*.json` |
| `npm run call -- servers/<site> <tool> '{"json":"args"}'` | Call one tool from the terminal |

Never run `npm install` inside a server folder and never create a second
`node_modules` or `package-lock.json`.

## 3. Servers

`servers.json` is the list. Today:

| Key | Folder | Site | Login | Can write |
|---|---|---|---|---|
| `job-hunt` | `servers\hub` | none (local data) | none | receipts, tracker, cover letters, employer-site forms |
| `kedma-tn` | `servers\kedma` | kedma.tn (public concours) | none | no |
| `emploi-tunisie` | `servers\emploi-tunisie-travail` | emploi-tunisie-travail.com | none | no |
| `concourstunisie` | `servers\concourstunisie` | concourstunisie.com | none | no |
| `ins` | `servers\ins` | concours.ins.tn | none | no |
| `talents2germany` | `servers\talents2germany` | candidate.talents2germany.de | cookies (token) | no |
| `tunisietravail` | `servers\tunisietravail` | tunisietravail.net | none | no |
| `tunisie-concours` | `servers\tunisie-concours` | tunisie-concours.tn | none | no |
| `emploitunisie` | `servers\emploitunisie` | emploitunisie.com | browser | applies |
| `tanitjobs` | `servers\tanitjobs` | tanitjobs.com | cookies | applies |
| `keejob` | `servers\keejob` | keejob.com | cookies | profile, CV, applies |
| `tunisiejob` | `servers\tunisiejob` | tunisiejob.tn | cookies | profile, applies |
| `bayt` | `servers\bayt` | bayt.com | browser | CV, applies |
| `indeed` | `servers\indeed` | indeed.com | browser | applies |
| `freelancermap` | `servers\freelancermap` | freelancermap.com | cookies | watchlist, messages, applies |
| `careeros` | `servers\careeros` | app.thecareeros.com | browser (token in page) | tracker only; applications go to employer sites |
| `tunisiefreelance` | `servers\tunisiefreelance` | tunisiefreelance.tn | browser (single-use refresh cookie) | proposals (cost units), save |
| `remoteboards` | `servers\remoteboards` | himalayas.app, jobicy.com, remoteok.com, arbeitnow.com (public APIs) | none | no (leads only; apply with `external_apply`) |
| `emploi-nat` | `servers\emploi-nat` | inscription.emploi.nat.tn (candidate space) + www.emploi.nat.tn | browser (JWT in the page's localStorage) | profile (address block) |
| `parallel` | none — hosted | none (web) | none | no |
| `browserless` | none — hosted | none (cloud browser) | API key in `BROWSERLESS_API_KEY` | no |
| `composio` | none — hosted | the mailbox and calendar | consumer key in `COMPOSIO_CONSUMER_KEY` | mail: move, send, label |

Three remote servers are declared under `remoteServers` in `servers.json` and
generated into the client configs like the rest:

- `parallel` — `https://mcp.parallel.ai/mcp`. Web search/fetch/research, not a job
  site: use it to check a company, a recruiter, a site's real behaviour or a
  tool's current documentation before acting. No key; `web_research` needs a
  Parallel login and is not configured.
- `browserless` — `https://mcp.browserless.io/mcp`. A hosted cloud browser for
  pages the local controller cannot reach. Scoped to OpenCode (`clients`),
  authenticated with the `BROWSERLESS_API_KEY` environment variable — the key is
  never written into a config file. Read-only helper; it never applies anywhere.
- `composio` — `https://connect.composio.dev/mcp`. The connected mailbox and
  calendar (Outlook account `<your-outlook-connection>`): application confirmations
  live in the `Candidatures` folder and are the fourth record of every
  application (section 7). Scoped to Freebuff/Codebuff (`clients`). Needs
  `COMPOSIO_CONSUMER_KEY`, a `ck_…` consumer key from the Composio dashboard —
  an `ak_…` project API key does **not** work on this endpoint. A client that
  reports "no tools" is missing that variable in its own environment; restart
  it after setting it.

`remoteServers` entries may carry `clients` (limits the entry to named clients)
and `headers` written in the neutral `${VAR}` form; `scripts/gen-mcp-config.mjs`
rewrites them to each client's own env syntax.

The browser-driven servers (`emploitunisie`, `bayt`, `indeed`, `careeros`, `tunisiefreelance`, `emploi-nat`, and
the hub's `external_apply`) share one Chrome tab. Use one of them at a time and
never run two browser-driven tools in parallel.

The two "emploi tunisie" servers are different sites: `emploi-tunisie` reads
announcements from emploi-tunisie-travail.com; `emploitunisie` is the job board
emploitunisie.com where applications are submitted.

Three read-only servers now cover Tunisian public-sector concours, and they are
three different sites, not mirrors: `kedma-tn` (kedma.tn), `emploi-tunisie`
(emploi-tunisie-travail.com) and `concourstunisie` (concourstunisie.com, Arabic,
~4,800 posts). The same concours is often announced on more than one of them, so
one role seen on all three is still one application — check the hub's
`find_application` before treating any of them as new.

Email is not a server here. Email applications are sent with the user's
connected mail tool (Composio Outlook or Gmail) and recorded with the hub.

## 4. Rules that are never broken

1. **Applying is irreversible.** Before any apply tool: read the job, confirm it
   is open, and call the hub's `find_application` (the same role is often posted
   on several boards). Never apply twice to the same role.
2. **The human approves anything sent in their name.** Every apply, message or
   email tool runs as a dry run first. Show the human the exact text and
   recipient; submit only after they say yes for that specific item. A general
   "apply to everything" is approval to prepare, not to send unseen text.
3. **Every application leaves a receipt and a tracker row.** Portal servers
   write both. For email, employer-site and public-sector applications call the
   hub's `record_application` (or use `external_apply`, which records itself).
4. **Never invent facts.** Form answers and cover letters use only what
   `get_profile`, the CV and the documents say. If a form asks something the
   profile does not answer, ask the human. Never guess a grade, a date or a
   salary.
5. **Secrets stay where they are.** Never print, log, copy, commit or paste
   cookie values, tokens, passwords or OTP codes, and never put them in a
   Markdown file. Sessions live in `sessions\`, passwords in `vault\`.
   The CIN, passport and tax numbers come only from `get_profile` with
   `include_sensitive: true`, only when a form field needs them, and are never
   written into this repository.
6. **Do not get around bot checks.** Cloudflare, CAPTCHA, OTP, email
   verification and account creation are done by the human in the controlled
   browser window. Ask and wait.
7. **Never type a password.** If a session expired, say which site, ask the
   human to sign in in the controlled browser (or export fresh cookies), then
   continue.
8. **Private data never enters this repository.** No profile, tracker, receipt,
   cookie or screenshot under `C:\Projects\job-hunt` except the gitignored
   `tools\browser\profile` and `screenshots`.
9. **Do not move or rename folders, and do not create new top-level folders,
   loose scripts or "notes" files.** New code goes in an existing server or a
   new `servers\<site>` made with the playbook. Throwaway files go in the
   system temp folder and are deleted when done.
10. **Leave it green.** Run `npm run check` before saying work is finished, and
    say plainly what was not tested live.

## 5. How to work a job search session

The method behind these steps — the observe/verify/record/learn loop, the browser
controller, form filling, API discovery, the letter rules and the failure
playbook — is `docs\AGENT-MANUAL.md`. Read it before a real applying session.
`docs\MASTERY.md` is the training layer on top of it: the nine gates, the
evidence ladder, the drills and the rule for promoting a lesson into a skill.
A fresh agent reads it once before its first application and after every
repeated failure.

1. `job-hunt` → `get_workspace_info`, then `doctor`. Fix or report anything red.
2. Search with the portal servers (`search_jobs` / `search_projects`), read the
   full posting (`get_job` / `get_project`).
3. Screen against the preferences in the profile. Skip non-matches and say why.
4. `find_application` for each candidate job. Skip anything already applied to.
5. If a cover letter is needed: `get_cover_letter_context`, write it from those
   facts, show it, then `save_cover_letter`.
6. Dry-run the apply tool, show the human, then submit what they approved.
7. If the Apply button leads to another site, use the hub's `external_apply`
   (dry run first). If that site needs an account or a CAPTCHA, hand over to the
   human and afterwards call `record_application`.
8. Finish with `application_stats` and `upcoming_deadlines`, and tell the human
   what was sent, what was skipped and what is waiting on them.

Email application: write the email, show it, send it with the mail tool after
approval with the compact CV attached (`cv\CV.pdf`),
then `record_application` with `channel: "email"` and `sent_to`.

## 6. Changing code

- Read `docs\HANDOFF.md`, then `docs\PLAYBOOK.md`. Neither is optional.
- When you learn something (a site changed, a tool failed, a fix worked), add a
  dated entry to `docs\LEARNINGS.md` and update the affected server's
  `docs\01-flow.md` in the same change. Playbook section 9 says how.
- Each server's own `docs\` describe that site's verified behaviour. When you
  learn something new about a site, write it there in the same change.
- Shared behaviour (receipts, tracker, sessions, browser, form filling, paths)
  belongs in `packages\core`, never copied into a server.
- A new server must be added to `servers.json`, then `npm install`,
  `npm run check`, `npm run config`.
- This is a git repository. Commit after every completed change, in one focused
  commit with a message that says what changed and why (the human asked for this
  on 2026-11-18). Never commit secrets, receipts, profiles or cookie files.

## 7. Submission log

Every application sent is recorded the same day in `docs\SUBMISSIONS.md`, and this
rule lives here so it survives any session. The workspace also needs the receipt
under `receipts\<portal>\` and the tracker row (rule 4.3). Keep both append-only:
never edit or delete a past row, and add a `withdrawn (duplicate)` row instead of
removing a wrong submission. If a portal shows an application with no receipt,
reconcile it with `observe_portal_applications` before claiming it was sent.

### The mailbox is the fourth record

The Outlook mailbox (through `composio`, account `<your-outlook-connection>`) is
evidence, not a convenience. Rules:

1. **One folder.** Application confirmations live in the `Candidatures` folder.
   Interview invitations and anything that needs a reply stay in the Inbox, and
   are answered, not filed.
2. **Strays are moved in.** After reading mail for applications, any
   confirmation sitting outside `Candidatures` (Inbox, Junk, Archive, a thread
   started by a reply) is moved into it. Moving mail is a write in his name:
   list what will move, with sender, subject and date, and get one yes for the
   batch before moving anything. Never delete, never archive instead.
3. **A confirmation is the strongest receipt.** Employer-site applications
   (`external_apply`) have no portal to confirm them; the email is the proof.
   When a confirmation exists for an application that has no receipt, record it
   with `channel: "direct"` (or `email`, when it was posted to an address) and
   put the mail subject and date in `notes`. Reference the message, do not
   quote it at length and never copy an attachment into the repository.
4. **A confirmation never over-rides a receipt.** Same role, same employer, one
   application. If the mailbox shows a confirmation for something already on
   record, it is not a second application; it is the proof the first one landed.
   Say so, do not apply again.
5. **Absence is not evidence.** No confirmation means unknown, not rejected and
   not sent. Check the site (`observe_portal_applications`, `list_applications`)
   before concluding anything or re-applying.
6. **Mail is read-only by default.** Reading, searching and summarising is free.
   Sending, replying, moving and labelling are dry-run first, shown to him, and
   sent only after he approves that exact text or that exact batch of messages.
## 8. After changing server code

A running MCP client keeps the old build in memory. After `npm run check`, the
fix is only live in a fresh process: restart the client session, or verify with
`npm run call -- servers/<site> <tool> '{...}'`, which always uses `dist`. Never
conclude a fix failed from a tool call served by a stale process.
- Never delete or rewrite a receipt, even one that turns out wrong. Write a
  correcting row (`withdrawn ...`) or a fresh receipt with a note. Deleting
  evidence is how the Tanit Web confirmation was lost on 2026-11-18.
## 9. Skills

Before a repeatable task (applying on a given ATS, recording an application,
driving the shared browser), read the matching skill in
`.agents\skills\<name>\SKILL.md`; the index and the writing rules are in
`docs\SKILLS.md`. After a task teaches you something verified, write the date in
`docs\LEARNINGS.md` and revise the skill in the same change. `npm run check`
validates every skill, so a malformed one fails the build.