# job-hunt

MCP servers for the candidate's job search: one server per job site, a hub that knows
the candidate's profile, documents and every application, a shared core library
and a visible browser for the sites that need one.

## Using this copy

This is a cleaned copy for friends: it contains no personal data, no CV, no sessions and no
application history. **Open the folder in your AI tool and tell it: "Follow
docs/GETTING-STARTED.md".** It installs everything, creates your private data folder from
`docs/templates/private-data`, asks you the questions in `docs/FIRST-RUN-QUESTIONS.md`, and
helps you sign in to the job sites. To add a site, see `docs/ADD-A-PLATFORM.md`.

Everything personal lives outside the repo and is yours to create:

- **Your data folder**: `%USERPROFILE%\Documents\work applications` (or set `JOB_HUNT_DATA`).
  The hub reads `profile\applicant-profile.md`, `tracker.md` and `receipts\` from there.
- **Your CVs**: `%USERPROFILE%\Documents\Projects\MY CV\current\CV - English.pdf` and
  `CV - French.pdf` (or set `JOB_HUNT_CV_DIR`, or each server's `*_CV_FILE`).
- **Keejob phone**: set `KEEJOB_PHONE` to `216::<your number>` (or pass `phone` to `apply_job`).
- **Bayt CV id**: set `BAYT_CV_ID` (the `cv_id` in your Bayt CV page URL) before editing the CV.
- **Sign-ins**: run `npm run browser`, sign in to each site yourself in that window, then
  `npm run session -- <server>`. Logins, captchas and email codes are always done by you.
- The docs mention an example candidate ("the candidate", Ahmed Ben Salah) and example companies;
  replace them with your own details in your private data folder, never in the repo.

```powershell
cd <the folder you unzipped or cloned>
npm install
npm run build
npm run doctor      # is everything healthy?
npm run check       # build + typecheck + unit tests
npm run browser     # start the controlled Chrome (needed by bayt, indeed, emploitunisie, external_apply)
npm run config      # regenerate MCP client configs
```

## Using it from an AI tool

Open the tool in `C:\Projects\job-hunt`. `npm run config` generates one config
per tool from `servers.json`, so every tool sees the same servers:

| Tool | Config it loads from this folder | Instructions it reads |
|---|---|---|
| Claude Code | `.mcp.json` | `CLAUDE.md` → `AGENTS.md` |
| OpenCode | `opencode.json` | `AGENTS.md` |
| Kilo | `kilo.json` | `AGENTS.md` |
| Freebuff / Codebuff | `.agents\mcp.json` (answer yes when it asks to trust it, or start with `--trust-agents`) | `knowledge.md` → `AGENTS.md` |
| Claude Desktop | copy `mcp\claude-desktop.json` into its config | none: paste prompt 0 |

Whatever the tool, start every session with prompt 0 from
[docs/PROMPTS.md](docs/PROMPTS.md).

- Rules and layout: [AGENTS.md](AGENTS.md)
- Start here: [docs/HANDOFF.md](docs/HANDOFF.md)
- Prompts to give an AI: [docs/PROMPTS.md](docs/PROMPTS.md)
- Writing a new server: [docs/PLAYBOOK.md](docs/PLAYBOOK.md)
- Unfinished and unverified work: [docs/ROADMAP.md](docs/ROADMAP.md)

Private data (profile, tracker, receipts, sessions, vault) lives in
`C:\Users\<you>\Documents\work applications`, never in this repository.


Skills: verified procedures live in `.agents/skills/<name>/SKILL.md`; the guide and index are in `docs/SKILLS.md`, validated by `npm run check:skills`.
