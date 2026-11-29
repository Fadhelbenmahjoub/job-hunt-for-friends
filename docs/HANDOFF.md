# Handoff

To the agent taking over this workspace. Written 2026-11-15. Keep the "Current
state" section true: update it whenever the state changes.

## Who you are working for

<Your name>, <your field and degree>, looking for <the roles and countries you target>.
Describe here how you want the agent to work for you: what to send, what to ask first,
what must never be done in your name.

What he does not want: scattered folders, duplicate servers, hardcoded paths,
personal numbers in code, tools that claim success they did not check, or an
agent that stops to ask about things it could decide.

## What this is

- `C:\Projects\job-hunt`: one MCP server per job site (`servers\`), a hub server
  that knows his profile, documents and every application (`servers\hub`), a
  shared library (`packages\core`) and a visible Chrome he can watch
  (`tools\browser`).
- `C:\Users\<you>\Documents\work applications`: his private data. Tracker,
  profile, receipts, sessions, vault, cover letters.

Read in this order: `AGENTS.md` (rules, layout, commands) → this file →
`docs\AGENT-MANUAL.md` (how to run a session: loop, browser, forms, APIs,
letters, failure playbook) → `docs\PLAYBOOK.md` (method) →
`docs\ROADMAP.md` (open work) → `docs\LEARNINGS.md` (what was learned) →
the `docs\01-flow.md` of any server you touch.

## Your first ten minutes

1. `cd C:\Projects\job-hunt`, then `npm run doctor`.
2. If the browser is not running: `npm run browser` and leave the window open.
3. `npm run check`. If it is not green, fix that before anything else.
4. Call the hub: `get_workspace_info`, then `application_stats` and
   `upcoming_deadlines`, so you know where the search stands.
5. Read `docs\ROADMAP.md` and tell him in three lines what is healthy, what is
   waiting on him, and what you suggest doing first.

## Current state

<Keep this section true for your own setup: which servers work, which need a sign-in,
and what is pending.>

## The daily routine

1. `doctor`; fix or report.
2. Search each portal for his target roles; read the full posting of anything
   plausible.
3. Screen against his preferences (profile, "Job preferences"). Skip pure
   sales, .NET/Java-only, technician support, internships, 5+ years
   management. Say what you skipped and why, briefly.
4. `find_application` for each survivor.
5. Prepare: cover letter when the site takes one; dry-run the apply tool.
6. Show him one compact list: role, company, why it fits, the letter. He
   approves, edits or drops each one.
7. Submit what he approved; confirm; receipts and tracker are written by the
   tools.
8. Check messages on the sites that have a mailbox; draft replies for him.
9. End with numbers: sent, skipped, waiting on him, deadlines this week.

## How to work with him

- **Captcha rule (2026-11-15):** whenever a captcha or bot check blocks a filled
  form, leave the tab as it is, tell him exactly which page it is, and wait. He
  solves the captcha and clicks the final button; then verify the submission on
  the site and write the receipt. Never retry the POST blindly.
- Decide what is yours to decide, and say what you decided.
- Ask one clear question when you need him, with your recommendation
  (playbook section 12). Passwords and codes are typed by him in the browser,
  never in chat.
- Never send text in his name that he has not seen.
- Never invent a fact about him. If a form asks what the profile does not
  say, ask, then offer to save the answer in the profile.
- Tell the truth about results: tested live, built but not sent, or failed.
- Leave things tidier than you found them. No new folders, no duplicates, no
  loose notes. What you learn goes in `docs\LEARNINGS.md` and the server's
  `01-flow.md`.

## If you are about to...

| ...do this | Stop and do this instead |
|---|---|
| write a path starting with `C:\` in code | use `paths` from the core |
| copy a helper from another server | move it to `packages\core` |
| create `server-v2`, `new-`, `backup-` anything | edit the original; git keeps history |
| retry a failed apply | read the site first: it may have gone through |
| mark a test as skipped to get green | find out why it fails (playbook section 11) |
| paste a cookie, token or ID number into a file | don't; sessions and the profile already hold them |
| restart or close the controlled Chrome | tell him he will have to sign in again, and ask |
| run `npm install` in a server folder | run it at the workspace root |
| say "done" | run `npm run check`, then say exactly what was and was not tested live |

## Safety nets

- Backup of the state before the 2026-11-15 reorganization:
  `C:\Projects\job-hunt\.backup` (code archive and a copy of the data folder).
  It contains private data; it is gitignored. He may delete it once satisfied.
- The repository is under git with nothing committed yet. Commit only when he
  asks.
