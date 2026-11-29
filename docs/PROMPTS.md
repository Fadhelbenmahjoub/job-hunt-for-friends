# Prompts for the next AI

Copy one of these into a new session opened in `C:\Projects\job-hunt` (so the
MCP servers load: OpenCode reads `opencode.json`, Kilo `kilo.json`, Freebuff
`.agents\mcp.json`, Claude Code `.mcp.json`). Replace the parts in
`<angle brackets>`. Each prompt stands on its own.

If the model is weak or forgetful, paste prompt 0 first in every session.

---

## 0. Start of any session (always first)

```
You are working in C:\Projects\job-hunt, my job-search workspace.

Before anything else, read these files completely, in this order, and do not
skip any:
1. AGENTS.md
2. docs\HANDOFF.md
3. docs\PLAYBOOK.md
4. docs\ROADMAP.md
5. docs\LEARNINGS.md

Then run `npm run doctor` and `npm run check` from C:\Projects\job-hunt and
call the job-hunt MCP tools get_workspace_info, application_stats and
upcoming_deadlines.

Reply with at most ten lines: what is healthy, what is broken, what is waiting
on me, and what you suggest doing first. Do not change any file yet.

Rules you must keep for the whole session:
- Follow AGENTS.md exactly. If my request conflicts with it, tell me instead of
  breaking it.
- Never send an application, message or email I have not seen and approved.
  Dry run first, show me, then send.
- Never type a password, never ask me for one in chat, never print cookies or
  tokens. If a site is signed out, tell me which site and I will sign in in the
  controlled Chrome window.
- Never invent a fact about me. If a form needs something my profile does not
  say (salary, availability, right to work, freelance rate...), look in the
  profile section "12. Recruiter questions". If the answer is NOT PROVIDED, ask me
  one clear question and then save my answer there so nobody asks twice.
- When a page cannot be driven by the tools, follow docs\PLAYBOOK.md section 8.2
  (drive the controlled browser by hand) instead of giving up. Stop and ask me at a
  CAPTCHA, a password, an emailed code, or a question you cannot answer.
- Do not create new top-level folders, duplicate servers, or loose notes files.
- Say exactly what you tested live and what you did not.
```

---

## 1. Daily job search with all the servers

```
Do today's job search using the MCP servers in this workspace.

1. Health: job-hunt doctor. Tell me about anything red before continuing.
2. Search these servers for roles that match my profile preferences
   (full-stack, backend, AI/ML/LLM/data engineering, DevOps/cloud; Tunisia,
   Gulf, Europe, remote): tanitjobs, keejob, emploitunisie, tunisiejob, bayt,
   indeed, freelancermap, careeros. Also check kedma-tn and emploi-tunisie for
   public-sector concours and their deadlines.
   For the job boards with a search tool run `npm run sweep -- <server>` first (it
   already removes jobs I applied to), then read the full posting of every
   plausible result with the server's get_job and check the seniority asked.
3. Drop anything that is closed, already applied to (job-hunt
   find_application for every candidate), or outside my preferences. Keep a
   short list of what you dropped and why.
4. For each remaining job prepare the application without sending it:
   - cover letter when the site accepts one: job-hunt
     get_cover_letter_context, write it from those facts only, in the
     posting's language;
   - dry run of the server's apply tool;
   - if applying happens on another site: job-hunt external_apply as a dry
     run, and list any question you could not answer;
   - if it is by email: draft the email, do not send.
5. Show me one table: number, role, company, site, location, why it fits, and
   what will be sent. Put the letters under the table. Then stop and wait.
6. After I answer (for example "send 1, 3, 4; drop 2; change the letter of 5"),
   send exactly what I approved, confirm each one on the site, and make sure
   each has a receipt and a tracker row.
7. Read the mailboxes (freelancermap list_messages, and any other server that
   has messages). Draft replies for me to approve; send none without approval.
8. Finish with: sent, skipped, waiting on me, deadlines in the next 14 days,
   and anything you learned (add it to docs\LEARNINGS.md).

Limits: freelancermap allows 10 applications per month, so propose only the
best matches there. The browser-driven servers share one Chrome tab: use one at
a time.
```

---

## 2. Add a server for a new platform

```
Add an MCP server for <site name> (<https://site address>) to this workspace.
I want it to: <search jobs / read jobs / apply / edit my profile / read and
answer messages / upload my CV>.

Follow docs\PLAYBOOK.md section by section, in order, and tell me which
section you are on as you go. In particular:

1. Section 2: tell me whether a server for this site already exists, how the
   site logs in, and whether you have a working session. If you need me to
   sign in, ask me to do it in the controlled Chrome window at the exact
   address, wait for me, then verify.
   For a cookie-based site, after I sign in run `npm run session -- <portal>`
   to save the login; never ask me to paste a password.
2. Section 3: study the real site before writing code. Find its own JSON API
   or embedded JSON. For every action that sends or changes something, find
   the site's own request and copy it exactly. Write what you verified in
   servers\<site>\docs\01-flow.md, marking each item "verified live" or "read
   from site code, not yet called".
3. Sections 5 to 8: copy the structure of the closest existing server
   (freelancermap for cookies, careeros for a token inside the page, bayt for
   pages behind a bot check). Use packages\core for paths, receipts, tracker,
   sessions, the browser client and the form driver. No hardcoded paths.
   Every tool that sends or changes something is a dry run by default, checks
   for duplicates, confirms the result on the site, then writes a receipt and
   a tracker row. Profile tools show before and after for each field.
   If postings send people to another website to apply, return the link and
   let the hub's external_apply handle it.
4. Sections 9 and 10: unit tests offline, smoke test live and read-only,
   register in servers.json, `npm install`, `npm run check`,
   `npm run check:live -- <key>`, `npm run config`, `npm run doctor`. Update the
   table in AGENTS.md, docs\ROADMAP.md, docs\LEARNINGS.md and docs\HANDOFF.md.

Do not send any real application, message or profile change while building.
When the server is ready, tell me: what works and was tested live, what is
built but not yet sent for real, and what you need from me. Then ask me to
pick one real posting for a supervised first run.

Do not commit unless I say so.
```

---

## 3. Fix or extend an existing server

```
<Server name> is not working properly: <what I saw, or the error text>.
(or: Add <tool or capability> to the <server name> server.)

1. Run `npm run doctor` and `npm run check:live -- <key>` and show me the
   failure.
2. Use the table in docs\PLAYBOOK.md section 11 to decide whether it is a
   signed-out session, a bot check, a changed page, a changed endpoint or a
   rate limit. Tell me which, with the evidence, before changing code.
3. If it needs me (sign-in, bot check), ask me and wait.
4. If it needs a code change: look at the real site again, fix the server,
   add or update a unit test for the new behaviour, never weaken a test.
5. Update servers\<site>\docs\01-flow.md and add an entry to docs\LEARNINGS.md.
6. Run `npm run check` and `npm run check:live -- <key>` and report the result.

Do not send any real application or message as part of the fix.
```

---

## 4. Update my profile on the job sites

```
Review my profile on every server that exposes one (keejob, tunisiejob, bayt,
indeed, freelancermap, careeros, emploitunisie) against my real data:
job-hunt get_profile, my CV files (job-hunt list_documents, kind "cv") and
profile\applicant-profile.md.

For each site, list: fields that are empty, out of date or inconsistent with
my CV, and the exact new value you propose with where it comes from. Do not
change anything yet. If a site asks for something my data does not contain
(expected salary, availability, notice period), ask me once and offer to save
my answer in the profile file.

After I approve, apply the changes one site at a time with the server's
update tool (dry run, then real), re-read the profile to confirm, and give me
a before/after list. Where a server has no update tool yet, say so and add it
to docs\ROADMAP.md instead of improvising.
```

---

## 5. Weekly maintenance

```
Do the weekly maintenance of this workspace.

1. `npm run doctor`, `npm run check`, `npm run check:live`.
2. For every failure, diagnose with docs\PLAYBOOK.md section 11 and fix what
   is a code problem. Tell me which sites need me to sign in.
3. Compare job-hunt list_applications with each site's own list_applications
   and report differences (applications on a site with no receipt, or the
   reverse). Do not create receipts by guessing; show me the list.
4. job-hunt upcoming_deadlines: tell me what closes in the next 14 days and
   what each needs from me.
5. Update docs\ROADMAP.md, docs\LEARNINGS.md and the "Current state" table in
   docs\HANDOFF.md so they are true today.
6. Report in under fifteen lines.
```

---

## Tips for getting good work from a free model

- One prompt, one job. Do not combine "add a server" with "apply to jobs".
- If it starts writing code before reading the files, stop it and paste
  prompt 0 again.
- If it says "done", ask: "Show me the output of npm run check and
  npm run check:live." No output means not done.
- If it wants to create a new folder, a second copy of a server, or a notes
  file, say: "AGENTS.md rule 9."
- If it asks for your password or a cookie in chat, refuse and say: "I will
  sign in in the controlled browser; tell me the address."
- Long sessions drift. Start a new session for each new task; the documents
  carry the memory, not the chat.


## Before a repeatable task

Load the matching skill from `.agents/skills/` (index: `docs/SKILLS.md`). If the task produced a new verified lesson, add a dated line to `docs/LEARNINGS.md` and update the skill.
