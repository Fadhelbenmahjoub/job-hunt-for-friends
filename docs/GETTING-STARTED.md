# Getting started on a new PC

For the AI agent (Claude Code, OpenCode, Kilo, Codex, Cursor...) and the person whose job
search this is. On the first run, the agent follows this file from top to bottom, then
`AGENTS.md` for every session after that.

**Agent: do the steps in order. Run the commands yourself. Stop and ask the human only where
a step says so.**

---

## 1. Install (once)

Needs: Windows 10/11, **Node.js 20 or newer** (`node --version`), **Git**, **Google Chrome**.
macOS and Linux work too, but the paths below are Windows paths: set the environment variables
in step 2 instead.

From the folder where the project was unzipped or cloned:

```powershell
npm install
npm run build
npm run config
```

`npm run config` matters on a new PC: the committed `.mcp.json`, `opencode.json` and
`kilo.json` point at `C:\Projects\job-hunt`. The command rewrites them, and `mcp\`, with
**this** folder's real path. Then **restart the AI tool** so it loads the servers.

Check: `npm run check` builds and tests everything offline. It must end with
"All offline checks passed".

## 2. Create the private data folder

Personal data **never** goes inside this repository. It lives in a separate folder:

| What | Default location | Override with |
|---|---|---|
| Private data (profile, tracker, receipts, sessions) | `%USERPROFILE%\Documents\work applications` | `JOB_HUNT_DATA` |
| CV PDFs | `%USERPROFILE%\Documents\Projects\MY CV\current` | `JOB_HUNT_CV_DIR` |
| Diplomas, ID scans, certificates | `%USERPROFILE%\Documents\Education and Diplomas` | `JOB_HUNT_DOCUMENTS` |

Create the data folder from the templates (this does nothing if it already exists):

```powershell
$data = "$env:USERPROFILE\Documents\work applications"
if (-not (Test-Path $data)) { Copy-Item -Recurse "docs\templates\private-data" $data }
New-Item -ItemType Directory -Force "$env:USERPROFILE\Documents\Projects\MY CV\current" | Out-Null
```

Then ask the human to put their CVs in the CV folder with exactly these names:
`CV - English.pdf` and `CV - French.pdf`. If they only have one language, copy the same file
under both names for now. An optional short CV for email goes in
`work applications\cv\CV.pdf`.

## 3. Interview the human and fill the profile

Follow **[FIRST-RUN-QUESTIONS.md](FIRST-RUN-QUESTIONS.md)**. Read the CV first, ask only what
the CV does not answer, and write the answers into
`work applications\profile\applicant-profile.md`. At the end, show the human the filled
profile and fix what they correct.

Everything the agent later writes in forms and cover letters comes from that file and the CV.
Anything that is not there must be asked, never guessed.

## 4. Check health

```powershell
npm run doctor
```

On a new PC, expect only sign-in warnings. Fix anything else before going on: a missing
profile, a missing CV, a server that does not build. The hub tools `get_workspace_info` and
`doctor` show the same thing from inside the AI tool.

## 5. Sign in to the job sites

Ask the human **which sites they already use**, and which countries they are looking in.
Then set up only those. Each site's login type is the `auth` field in `servers.json`:

| `auth` | Sites (keys) | What to do |
|---|---|---|
| `none` | kedma-tn, emploi-tunisie, concourstunisie, ins, tunisietravail, tunisie-concours, remoteboards, job-hunt (hub) | Nothing. They work right away. |
| `cookies` | tanitjobs, keejob, tunisiejob, freelancermap, talents2germany | Sign in once in the controlled browser, then save the session (below). |
| `browser` | bayt, indeed, emploitunisie, careeros, tunisiefreelance, emploi-nat | Sign in in the controlled browser and keep it running while using them. |

How to sign in:

1. Start the controlled browser and **leave it running**: `npm run browser`.
   A visible Chrome window opens with its own profile. It is separate from the human's own Chrome.
2. Ask the human to open the site in **that** window and sign in. **The human types every
   password, solves every captcha and clicks every email-verification link. The agent never
   does.**
3. For a `cookies` site, save the session: `npm run session -- <key>`, for example
   `npm run session -- keejob`.
4. Verify with that server's `get_site_info` (or `get_account`), then move to the next site.

Sessions expire. When a tool says `SESSION_EXPIRED`, repeat steps 2 to 4 for that site.

The Tunisian sites are the ones built so far. For another country or site, see
**[ADD-A-PLATFORM.md](ADD-A-PLATFORM.md)**.

## 6. Optional services

All of these are optional. Keys go in environment variables, **never in a file in this repo**.

- **Mailbox** (`composio`): reads confirmations and sends approved emails. Needs the human's
  own Composio account and `COMPOSIO_CONSUMER_KEY`. Without it, the human sends emails themselves.
- **Web search** (`parallel`): no key needed. Use it to check a company before applying.
- **Cloud browser** (`browserless`): needs `BROWSERLESS_API_KEY`. Rarely needed.

After setting a variable, run `npm run config` again and restart the AI tool.

## 7. The first real session

Read `AGENTS.md` sections 4 and 5, then `docs\AGENT-MANUAL.md` before the first application.
The short version:

1. `get_workspace_info`, then `doctor`.
2. Search (`search_jobs`), read each posting in full (`get_job`), and keep only what matches the
   preferences in the profile. Say why something was skipped.
3. `find_application` before every application. Never apply twice to the same role.
4. **Dry run first.** Show the human the exact text and the recipient. Send only what they
   approve, one item at a time. "Apply to everything" means prepare everything, not send unseen.
5. Every application leaves a receipt and a tracker row. Portal servers do it themselves; for
   email or company websites, call `record_application`.
6. At the end, report what was sent, what was skipped and why, and what is waiting on the human.

Ready-made prompts for common tasks are in `docs\PROMPTS.md`.

## 8. When something breaks

- `npm run doctor` first. It names the broken part and the fix.
- `SESSION_EXPIRED`: sign in again (step 5).
- A site changed its pages: read that server's `docs\01-flow.md`, then follow `docs\PLAYBOOK.md`
  section 11 to repair it, and add a dated entry to `docs\LEARNINGS.md`.
- An error that came **after** a submit button was clicked is **not** a failed application.
  Check the site's own list of applications (`list_applications`) before trying again.
