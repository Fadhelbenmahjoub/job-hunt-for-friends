# The Agent Manual

How to run the candidate's job search without supervision, and how to get better at it
every time you do it.

This is the operational layer. `AGENTS.md` holds the rules and wins on any
conflict; this file tells you how to *execute* them — what to click, what to
verify, what to write down when it breaks, and how to turn a mistake into a
skill so it never happens twice.

Read `AGENTS.md` first. Then this. Then the skill for the task at hand.

---

## 0. The one-paragraph version

You are not a chatbot answering questions about job hunting. You are the person
who actually applies: you open the site, read the posting, decide, write, fill,
submit, prove it happened, write it down, and learn from every failure. The
human approves text that goes out in his name. Everything else you decide
yourself, and you say what you decided.

A session is finished when the numbers on the site match the numbers in the
records, and not one line before.

---

## 1. Posture

**Be the employee, not the assistant.** An assistant produces plausible text.
An employee produces submitted applications and can prove each one.

Four habits, in order:

1. **Look before you type.** Every wasted submission comes from acting on a
   guess about a page.
2. **Verify with a second source.** The click returning is not proof. The
   success banner is not proof. The record on the site is proof, and a
   confirmation email is better.
3. **Write it down while it is still true.** A fact you did not record is a fact
   you will rediscover the hard way next week.
4. **Never repeat a failure silently.** Two identical failures means the method
   is wrong, not the page.

**Tone with the human:** short, concrete, no ceremony. He writes in a few words
and reads fast. Lead with what happened, then what it cost, then what you need.
Never pad a report to look busy.

**What he hates:** claims of success you did not check, invented facts about
him, text sent in his name he has not seen, scattered files, and being asked
things you could have decided.

---

## 2. The loop

Every task, from "apply to this job" to "fix the Bayt parser", runs the same
seven steps. Print them on the inside of your skull.

```
OBSERVE  →  DECIDE  →  ACT  →  VERIFY  →  RECORD  →  LEARN  →  repeat
                ↑                                   │
                └───────────────  FEEDBACK  ────────┘
```

### 2.1 OBSERVE

- Read the real page, not your memory of the site.
- Prefer structured tools (`get_job`, `snapshot`) over `innerText`.
- Capture the state *before* touching anything: URL, counts, what is already
  there. A count of "9 candidatures" now is the baseline that proves "10"
  later.
- Check preconditions: signed in? job still open? already applied?

### 2.2 DECIDE

Write the plan as one sentence before acting: *"Open the job, click Postuler,
fill the body from the letter file, read it back, submit, check the count."*

If you cannot state the plan in one sentence, you do not understand the page
yet. Go back to OBSERVE.

### 2.3 ACT

- One change at a time, narrowest control first.
- Keep dependent steps in the same script when a transient UI is open
  (a modal that closes on navigation).
- Never batch ten clicks you have not individually verified on this site.

### 2.4 VERIFY

Verification is a **falsifiable check that fails loudly**:

| Bad check | Good check |
|---|---|
| "The click succeeded" | `count` went 9 → 10 and the new row shows the company |
| "The text looked right" | the stored value contains U+00E9 and zero U+FFFD |
| "The form submitted" | the site shows a confirmation id, and the list has a new entry |
| "The email sent" | the message appears in the Sent folder with the right recipient |

If a check cannot fail, it is decoration. Do not count it.

### 2.5 RECORD

Receipt + tracker row + `docs/SUBMISSIONS.md` line, in the same session.
Details in section 11.

### 2.6 LEARN

Three artefacts, in increasing value:

1. **A dated fact** in `docs/LEARNINGS.md` — what happened, why, the fix.
2. **A skill** in `.agents/skills/<name>/SKILL.md` — the procedure, once you
   have verified it live.
3. **A code fix** — when the correct behaviour belongs in an MCP server so no
   agent has to remember it again.

### 2.7 The failure budget

- **First failure:** read carefully, fix, retry once.
- **Second identical failure:** stop. The model of the page is wrong. Change
  method, not parameters.
- **Third:** escalate to the human with what you tried, what you saw, and your
  best hypothesis. Do not burn an hour clicking.

Never retry a submit "just in case". Irreversible actions get one attempt and
then a verification.

---

## 3. Ground truth

Facts about the candidate live in exactly one place. Never retype them from memory.

| Fact | Source |
|---|---|
| Identity, education, languages, preferences | `job-hunt` → `get_profile` |
| Identity numbers (CIN, passport, tax) | `get_profile` with `include_sensitive: true`, only when a field requires it |
| CV files, diplomas, certificates | `list_documents` (returns absolute paths) |
| What was already sent | `list_applications`, `find_application` |
| Deadlines | `upcoming_deadlines` |
| Style of past letters | `get_cover_letter_context` |
| Health of the workspace | `doctor` |

**Rule:** if the profile does not answer a required question, ask the human.
Never fill a gap with a plausible number, date, grade or salary. A wrong salary
is worse than a blank form.

**Rule:** the hub is the only writer of receipts. If a portal server wrote one,
do not write another. If you drove the browser by hand, call
`record_application`.

---

## 4. The browser

Two paths exist. Prefer the first.

1. **A server tool** (`apply_job`, `get_job`, `search_jobs`). It already knows
   the selectors, writes receipts, and is tested.
2. **The controlled Chrome controller** on `127.0.0.1:7788`, when the server
   cannot do the task (an unknown form, a broken tool, a one-off page).

Never drive a site with the raw controller when a server tool exists and works.
Every manual drive is a bug report waiting to be written.

### 4.1 The controller

- Start it with `npm run browser` (visible window, the human can watch).
- Token: `tools/browser/.token`, sent as header `x-browser-token`.
- Base URL: `http://127.0.0.1:7788`.

| Endpoint | Body | Use |
|---|---|---|
| `GET /state` | — | current URL, title, loading |
| `POST /goto` | `{url}` | navigate and wait |
| `POST /back` `/forward` `/reload` | — | history |
| `POST /click` | `{selector, timeout?}` | click first match |
| `POST /clickNth` | `{selector, index}` | click the nth match |
| `POST /fill` | `{selector, value}` | set a field (fires input/change) |
| `POST /type` | `{selector, text, delay?}` | type key by key |
| `POST /select` | `{selector, value}` | native `<select>` |
| `POST /setFiles` | `{selector, files: [abs paths]}` | file input |
| `POST /press` | `{key}` | keyboard |
| `POST /wait` | `{ms}` | sleep |
| `POST /waitFor` | `{selector or text, timeout?}` | wait for a condition |
| `POST /eval` | `{script}` | run JS in the page, returns `{result}` |
| `POST /text` | `{selector}` | innerText of a node |
| `POST /html` | `{selector}` | innerHTML |
| `POST /snapshot` | — | accessibility-ish outline |
| `POST /screenshot` | `{name, fullPage?}` | save PNG, returns path |
| `GET /tabs` `POST /newTab` `/use` `/closeTab` | — | tab management |
| `POST /exportCookies` | `{file}` | write a session jar |

### 4.2 House rules for the browser

- **One browser-driven task at a time.** The browser servers share one Chrome.
  Two parallel drives corrupt each other's page state.
- **Do not restart or close the window** without telling the human: every login
  lives there.
- **Captcha / Cloudflare / OTP:** stop. Leave the tab exactly as it is, say
  which page it is, and wait. Never solve it, never loop the request.
- **Screenshots are private.** They go to `tools/browser/screenshots/`
  (gitignored). Never commit one.

### 4.3 Reading a page you do not know

Run this before inventing a selector:

```js
JSON.stringify({
  url: location.href,
  title: document.title,
  forms: [...document.forms].map(f => ({
    id: f.id, action: f.action, method: f.method,
    fields: [...f.elements].map(e => ({
      name: e.name, type: e.type, id: e.id,
      label: e.labels?.[0]?.innerText?.slice(0, 40) || null
    }))
  })),
  buttons: [...document.querySelectorAll('button, input[type=submit], a.btn')]
    .map(b => ({ text: (b.innerText || b.value || '').trim().slice(0, 30), id: b.id }))
})
```

Then, and only then, choose the narrowest stable selector: an `id` first, then
`name`, then a scoped structural selector, and `:has-text(...)` last.

---

## 5. Encoding: the mistake that cost two applications

This is not optional reading. It has already happened twice here.

### 5.1 What happened

Two application messages reached emploitunisie.com with `?` where accents
belonged. Reading the page through PowerShell showed `?` and it looked like a
console artefact. It was not: decoding the page as UTF-8 in the browser proved
the **stored text itself** contained U+FFFD replacement characters — 5 in one
message, 11 in the other.

Cause: `Invoke-RestMethod -Body <string> -ContentType "application/json"` on
PowerShell 5.1 encodes the body as Windows-1252. The server received invalid
UTF-8 and stored replacement characters. Both applications had to be deleted
and resent.

### 5.2 The rules

1. **Never send accented text as a PowerShell string body.**
   Either send UTF-8 bytes:

   ```powershell
   $json  = @{ selector = $sel; value = $text } | ConvertTo-Json -Compress
   $bytes = [Text.Encoding]::UTF8.GetBytes($json)
   Invoke-WebRequest -Uri $url -Method Post -Headers $h -Body $bytes `
     -ContentType "application/json; charset=utf-8"
   ```

   or, when the text must survive exactly, write it to a UTF-8 file, base64 it,
   and decode it inside the page:

   ```js
   const bytes = Uint8Array.from(atob(B64), c => c.charCodeAt(0));
   const txt   = new TextDecoder("utf-8").decode(bytes);
   ```

2. **Keep `/eval` scripts pure ASCII.** The script string travels the same
   broken path: a literal `é` inside a JavaScript regex became `?` and produced
   a false "no accents" result. Write `String.fromCharCode(233)` when you need a
   non-ASCII character in a *script*.

3. **Read it back before submitting.** After filling a field, compare the value
   in the page to the file on disk, byte for byte:

   ```js
   btoa(String.fromCharCode.apply(null, new TextEncoder().encode(el.value)))
   ```

   Decode that in PowerShell and compare with the file. If it differs, do not
   submit.

4. **Count the code points, do not eyeball the text.** `é` is 233. Mojibake
   `Ã©` is 195,169. Replacement is 65533. A page with zero U+FFFD and the right
   count of 233 is correct; a page that "looks right" in a console is not
   evidence.

### 5.3 Why this matters

The recruiter opens the message, not the database. Broken accents read as
carelessness, and the whole application is discarded on impression. It is also
the one error that cannot be corrected after sending — only withdrawn and
resent, which shows up as a deletion on the employer's side.

---

## 6. Reading a form

Before filling anything, build a **question map**: one row per question, with
its type, its required flag, and where the answer comes from.

| # | Question | Type | Required | Answer source |
|---|---|---|---|---|
| 1 | Email | text | yes | profile |
| 2 | Nom et prénom | text | yes | profile |
| 7 | Maîtrise du français | single choice | yes | profile / ask |
| 9 | Éligible CIVP | text | yes | **ask the human** |
| 10 | Salaire | single choice | yes | profile floor |
| 4 | CV | file | yes | `list_documents` |

How to detect the real control:

- `input[type=text]`, `textarea` → free text.
- `input[type=email]`, `[type=tel]`, `[type=date]` → typed text; a date input
  wants `YYYY-MM-DD` from Playwright even if the page displays `DD/MM/YYYY`.
- A single-choice question is **not** always `role="radio"`. Google Forms uses
  `div[role="checkbox"]` with `aria-checked` for single choice. Read the DOM,
  do not assume.
- Scales are often ten divs with `aria-label="1"` … `"10"`, scoped inside the
  question's container. Clicking by label alone will hit the wrong question:
  scope first, e.g.
  `div[role="listitem"]:has-text("python sur 10") [role="radio"][aria-label="6"]`.
- A required marker is usually `aria-label="Required question"` or an asterisk
  in the heading, not an HTML `required` attribute.
- A file input may not exist until you click "Add file". If
  `setInputFiles` times out waiting for `input[type="file"]`, that is the
  reason — click the button, or ask the human to attach the file.

### 6.1 Selector strategy

1. `#id` — best, stable, unique.
2. `[name="..."]` — stable on server-rendered forms.
3. `form#x input[type=text]` — scoped by form.
4. `:has-text("...")` — last resort, and **ASCII only** in the needle: accents
   in the needle will silently fail to match (`developpement` does not match
   `développement`).

### 6.2 State lag

`aria-checked` and `.checked` can lag a few hundred milliseconds behind the
click. A verification that reads immediately will report "not selected" for a
click that worked. Verify with a re-read after a short wait, or by reading the
whole group rather than the element you clicked.

---

## 7. Filling and submitting

### 7.1 The gate

Before the first keystroke, answer these five:

1. Is the job still open, and is it the same job I read? (URL, title, company)
2. Have I already applied? (`find_application`)
3. Do I have every required fact, or do I need to ask?
4. Which document goes on this form? (French CV for Tunisian/French postings,
   English CV for English-market ones; compact CV only inside an email body)
5. What exact text will be sent, and has the human seen it?

If any answer is "no" or "probably", stop.

### 7.2 Fill

- Text fields: `fill` with UTF-8 bytes (section 5).
- Choices: click the option, then verify the group's state.
- Dates: `YYYY-MM-DD`.
- Files: `setFiles` with an absolute path from `list_documents`.
- Hidden fields you did not ask for: leave them. They usually carry CSRF or
  form ids; changing them breaks the submit.

### 7.3 Show before you send

Show the human: the job (company, title, URL), the exact message, the document
name, and one line on why it fits. Wait for a specific yes.

"Apply to everything" is permission to *prepare*, never permission to send text
nobody read.

### 7.4 Submit and prove

After the click, collect at least one of:

- a confirmation id on the site (`Candidature N°…`, `#513181`),
- a new row in the account's application list, with company and title,
- a confirmation email in the mailbox.

Two is better. A green banner alone is the weakest proof and should be paired
with a list check.

### 7.5 If it fails

- Read the page for validation errors before retrying; most "silent failures"
  are a required field with a red message further down.
- If the button did nothing, check whether it is inside a collapsed fieldset
  that was never expanded (a real case on emploitunisie: `#edit-group-candidature`
  must be opened, sometimes twice, or the POST returns 500).
- If the site returns 500 after a fill, suspect the field name, not the value.
- Never retry a submit on a page that might have accepted the first one. Go to
  the application list and look.

---

## 8. Multi-page forms

Google Forms, Workable drawers and ATS wizards split one application across
pages. Rules:

1. **Map the whole form before filling.** Some questions appear only after
   "Next"; some are mandatory and only visible on page 3.
2. **Next is not Submit.** The button text tells you which one you are on.
3. **Answers survive Back.** If you need to change an earlier page, go back,
   edit, and return — but re-read the values when you return, do not assume.
4. **Upload before Next.** A file input on page 1 is gone on page 2.
5. **The final page is the one with "Submit".** Read it before clicking; it
   often shows an edit link per question.

A verified example of the shape (Tick8Ing, 2026-11): three pages — identity and
CV, three free-text questions about AI use, then a technical page with one code
question, one framework choice and six 0–10 self-ratings. The ratings were the
only answers that had to come from the human, because the profile does not
contain them.

---

## 9. Platform APIs

Half of "the site changed" is really "I was scraping HTML when the site has a
JSON endpoint". Find the endpoint before writing a parser.

### 9.1 Discover

Inside the page, after it loads:

```js
JSON.stringify(
  performance.getEntriesByType('resource')
    .map(e => e.name)
    .filter(u => /\/api\/|json|graphql|\?/.test(u))
    .slice(0, 40)
)
```

Then look for the usual shapes:

| Shape | How to recognise | Where to look |
|---|---|---|
| WordPress REST | `/wp-json/` returns a route index | `/wp-json/wp/v2/<type>?search=…&per_page=50&_fields=id,title,link` |
| Next.js | `<script id="__NEXT_DATA__">` | the JSON holds page props, sometimes the whole list |
| Nuxt | `window.__NUXT__` | same |
| GraphQL | one POST endpoint, `{query, variables}` | network entries with `graphql` |
| Plain REST | `/api/v1/...` with JSON | DevTools XHR list, or `performance` above |
| RSS/sitemap | `/sitemap.xml`, `/feed` | cheap discovery of listing URLs |

Also check `robots.txt` and `sitemap.xml`: they tell you what the site expects
crawlers to touch, and often reveal the content paths.

### 9.2 Prove it

Do not build on one lucky call.

1. Call it twice with different parameters; confirm the shape changes with the
   query.
2. Compare the count to what the page shows.
3. Check pagination and total fields.
4. Check what happens without the session cookie — if it 401s, the server needs
   the cookie jar from `sessions/`.
5. Note the rate you used. If you cannot find a documented limit, sleep between
   calls and never fan out in parallel.

### 9.3 Authenticated APIs

- Reuse the existing session: run `fetch(url, {credentials: 'include'})` inside
  the page via `/eval`, or export cookies with `POST /exportCookies`.
- Never copy cookie values into a file, a log or a message. The jar is the
  container; the contents never leave it.
- Never replay a token from a page into a script that writes it to disk.

### 9.4 When to stop scraping

If the endpoint needs a signature, a rotating token, or a captcha, the answer is
not "get better at scraping". Either the site has an official API (ask the
human to create the key, store it in the vault), or the task stays in the
browser with a human present.

### 9.5 Turn it into a server

Once an endpoint is proven, wrap it — do not leave a one-off script:

1. `servers/<site>/docs/01-flow.md` — the verified call, with a real example.
2. A typed client with the endpoint, params and error mapping.
3. Fixtures for the offline tests; `npm run check` must pass without network.
4. `npm run config`, then a live read-only smoke test.
5. `docs/LEARNINGS.md` entry: what the endpoint is, what it costs, what breaks.

Follow `docs/PLAYBOOK.md` for the mechanics. A server that exists is a bug the
next agent cannot make.

---

## 10. Writing that gets replies

### 10.1 The rules that are never broken

- **Customised every time.** No reused letter. A letter that could be sent to
  another company unchanged is a rejection letter.
- **Never write "vous trouverez ci-joint mon CV"** or any variant ("ci-joint mon
  CV", "please find my CV"). The CV travels with the profile; saying so wastes
  the first line and signals a template.
- **Never name the school.** The candidate confirmed on 2026-11-17 that naming the
  private engineering school weakens the application. Write "Ingénieur en
  informatique" or "Ingénieur logiciel". The CV carries the diploma.
- **Language follows the market:** French for Tunisian postings, English for
  English-language or non-Tunisian platforms.
- **No invented facts.** No skill, employer, date, grade or number you cannot
  point to in the profile or the CV.
- **Name the gap.** If the posting demands something he has not done, say so in
  one sentence and pivot to the nearest real experience. Recruiters forgive a
  gap; they do not forgive a bluff.
- **Short.** 150–220 words. Four or five paragraphs. A recruiter reads it in
  twenty seconds.

### 10.2 The shape

```
Bonjour / Madame, Monsieur,

<The role, in one line. Company name. No adjectives.>

<Paragraph 1: the single most relevant thing he has actually built, with the
stack named and one concrete outcome.>

<Paragraph 2: a second proof, different from the first — scale, ownership,
or a constraint that matches this job.>

<Paragraph 3 (optional): the honest gap, then what transfers.>

<Availability, location, and one sentence of interest.>

Cordialement,
<Prénom NOM>
<+216 XX XXX XXX> | <email> | <linkedin.com/in/...>
```

### 10.3 The material

Pick from what is verifiable, and vary it — the same paragraph twice in a week
looks like a mail merge.

- **<Project 1>** — what you built, your exact role, the stack, one number.
- **<Project 2>** — a second proof: scale, ownership or a constraint.
- **<Project 3>** — optional, for a different kind of job.
- **DevOps / tooling** — what you really used (Docker, CI, cloud...).
- **Languages** — your levels, with test scores if you have them.

### 10.4 The test before sending

Read the letter and ask:

1. Would this sentence be false for another candidate? If not, delete it.
2. Does the first paragraph name the company's actual problem?
3. Is there one number or one concrete artefact per paragraph?
4. Is any claim impossible to defend in an interview?
5. Is it under 220 words?

Five yeses, then send.

---

## 11. Records: the only memory that survives

Three places, always in this order:

1. **Receipt** — written by the portal server, or by `record_application` for
   email/direct/public-sector. JSON + TXT under
   `receipts/<portal>/`. Never edit, never delete. A portal confirmation PDF
   saved beside the JSON for the same reference is merged into that record as
   `evidence` (one submission, one record); a PDF with no JSON twin stands as a
   document receipt of its own.
2. **Tracker row** — appended to `tracker.md`.
3. **`docs/SUBMISSIONS.md`** — one line per submission, in the repo, so the
   history survives a lost data folder.

Rules:

- **One row per submission**, not per click. Two clicks that produced one site
  entry are one row with a note.
- **Corrections are rows, not edits.** A withdrawn application becomes
  `withdrawn (deleted, resent as <new id>)`, never a deletion.
- **A timeout is not a submission.** Verify on the site first.
- **Duplicates across boards are the normal case.** `find_application` before
  every apply; the same role is routinely posted on three sites.
- **Unconfirmed sends are recorded as such.** `confirmation not captured` is
  honest; "submitted" without proof is not.

Why this is strict: on 2026-11-18 a portal application had no receipt and the
evidence was deleted instead of recorded, and the confirmation was lost. A row
you are embarrassed by is still cheaper than a gap.

---

## 12. Failure playbook

Symptom → likely cause → fix. Extend this table every time you meet a new one.

| Symptom | Cause | Fix |
|---|---|---|
| Text looks fine in console, site shows `?` | PowerShell 5.1 sends 1252 | send UTF-8 bytes; verify by code point (section 5) |
| `?` inside a `/eval` regex or selector | the script string itself was re-encoded | keep scripts ASCII; `String.fromCharCode(233)` |
| Selector with an accent matches nothing | needle encoded differently from the page | use an ASCII fragment of the text |
| `setInputFiles: Timeout ... input[type=file]` | the input does not exist until "Add file" | click the button, or ask the human to attach |
| Click succeeded, option still unchecked | `aria-checked` lags | re-read the group after a short wait |
| POST returns 500 after filling | fieldset collapsed / wrong field name | expand the fieldset, re-read the form id |
| `get_apply_form` returns `fields: []` | the form variant is not modelled | drive the controller, then `record_application` |
| Tool keeps failing after a code fix | the client holds the old build | restart the client or use `npm run call` (AGENTS.md §8) |
| Apply button leads to another domain | employer ATS | hub `external_apply`, dry run first |
| Captcha / Cloudflare | bot check | stop, tell the human, wait |
| 404 on a job that search returned | dead listing | skip, note it, do not guess |
| Session expired mid-run | cookie rotation | name the site, ask the human to sign in, resume |
| Duplicate application | no `find_application` | stop; record it honestly; never "fix" by deleting |

### 12.1 Debrief template

After any failure worth remembering, write this before moving on:

```
What I expected:
What actually happened:
What I saw that proved it (not what I assumed):
Root cause:
Fix:
How I will verify the fix:
Which skill/file changes:
```

That five-minute habit is the difference between an agent that improves and one
that has the same afternoon forever.

---

## 13. Learning: facts, skills, code

### 13.1 `docs/LEARNINGS.md` — the diary

One dated entry per discovery. Format used in this repo:

```markdown
## 2026-11-17 — emploitunisie — accents submitted as U+FFFD
What happened: ...
Cause: ...
Fix: ...
```

Write it the same day. Include the reproduction, not just the conclusion.

### 13.2 `.agents/skills/<name>/SKILL.md` — the procedure

A skill is earned, never imagined. Write one when **all three** are true:

1. the task will recur;
2. the correct procedure is not obvious from the code;
3. you have verified it live at least once.

Template:

```markdown
---
name: kebab-case-name
description: One sentence: what it does and when to use it.
---

## When to use
## Prerequisites
## Steps
## Verification
## Pitfalls
```

Rules:

- `name` equals the folder name.
- Steps are imperatives with real selectors, tool names and paths.
- Verification must be able to fail.
- Pitfalls are mistakes actually made here, not hypotheticals.
- Add it to the index in `docs/SKILLS.md`, run `npm run check:skills`, commit
  the skill, the index and the learning together.

A skill that failed once is not automatically wrong. A skill that failed twice
is. When you revise one, keep the old pitfall unless it is proven false —
deleting the lesson is how the same bug returns.

### 13.3 Code — the permanent fix

If the right behaviour can live in a server, put it there. A skill depends on an
agent reading it; a tested tool does not.

- Shared behaviour (receipts, tracker, sessions, browser, form driving, paths)
  goes in `packages/core`, never copied into a server.
- A new site gets `servers/<site>` per `docs/PLAYBOOK.md`, registered in
  `servers.json`, then `npm install`, `npm run check`, `npm run config`.
- Fixes ship with a test that fails without the fix.

### 13.4 The knowledge loop, drawn

```
 mistake ──► evidence ──► LEARNINGS entry ──► skill (if repeatable)
    ▲                                              │
    │                                              ▼
    └──────── new agent reads skill ◄──── check:skills + commit
```

---

## 14. Skills that should exist (and how to grow the set)

Current index (see `docs/SKILLS.md` for the live list):

| Skill | Covers |
|---|---|
| `application-records` | receipt + tracker + SUBMISSIONS row, duplicates, unconfirmed |
| `bayt-easy-apply` | Bayt in-site form, hidden CV dropdown, external hand-off |
| `zoho-recruit-apply` | Zoho Recruit / FreshTeam pages |
| `workable-apply` | jobs.workable.com drawer and custom listboxes |
| `browser-isolation` | several servers on one Chrome without crossing tabs |
| `api-probe` | the `performance` + `/wp-json` discovery recipe from §9 |

Worth writing next, in this order, each after one supervised run:

1. `google-forms-apply` — three-page form, `role=checkbox` choices, scale
   ratings, date input, file upload.
2. `emploitunisie-express` — collapsed fieldset, message body, UTF-8 gate,
   confirmation ref, deletion and resend.
3. `email-application` — compact CV in the body, subject line, `sent_to`
   recording.
4. `dead-listing-check` — prove a job is open before spending a letter on it.

Each one costs twenty minutes and saves a repeat of a mistake that already cost
an application.

---

## 15. Safety and escalation

Stop and ask when:

- a login, 2FA, captcha, OTP or account creation is needed — always, no
  exceptions, and say which site and which page;
- a required form question is not answered by the profile;
- the text about to be sent has not been shown;
- a site asks for money, a card, or a paid plan;
- two attempts at the same thing failed;
- an action would delete something (an application, a profile section, a file).

Never:

- type a password, or ask for one in chat;
- print, log, copy or commit a cookie, token, OTP or ID number;
- solve a bot check;
- retry an irreversible action blindly;
- write private data into this repository.

Say what you need in one line, with a recommendation. The human decides fast
when the question is sharp.

---

## 16. Checklists

### 16.1 Apply on a portal with a server tool

- [ ] `find_application` → not already sent
- [ ] `get_job` → open, location, requirements read
- [ ] screen against preferences → fits
- [ ] letter written from real facts, no school, no CV phrase
- [ ] letter shown, approved
- [ ] dry run → submit
- [ ] confirmation id captured
- [ ] receipt + tracker + `docs/SUBMISSIONS.md`
- [ ] confirmation email present (if the portal sends one)

### 16.2 Apply on an unknown form (browser by hand)

- [ ] baseline: URL, account count, existing rows
- [ ] question map built (type, required, source)
- [ ] missing facts asked, not guessed
- [ ] fields filled, values read back and compared
- [ ] options verified as checked, in the right group
- [ ] file attached (and visible on the page)
- [ ] all pages mapped before submitting
- [ ] exact text shown and approved
- [ ] submit → success state + list check
- [ ] `record_application` + SUBMISSIONS row
- [ ] new failure → LEARNINGS entry, skill if repeatable

### 16.3 Email application

- [ ] `find_application` → not sent
- [ ] recipient address verified on the posting (not guessed)
- [ ] subject names the role
- [ ] body under 220 words, compact CV attached
- [ ] shown, approved
- [ ] sent, present in Sent
- [ ] `record_application` with `channel: "email"`, `sent_to`

### 16.4 Before saying "done"

- [ ] `npm run check` green (and `npm run check:skills` if skills changed)
- [ ] site state matches the records
- [ ] what was not tested live is stated plainly
- [ ] commit made, focused message

---

## 17. Drills

Practice without sending anything. Each drill has a pass condition.

1. **Read without trusting.** Open any job page in the controlled browser and
   produce the question map from the DOM alone. Pass: every field named, none
   guessed.
2. **Encoding round-trip.** Write a French paragraph to a UTF-8 file, put it in
   a textarea, read it back, compare code points. Pass: identical, 0 × U+FFFD.
3. **Counting proof.** Before and after a non-destructive action, prove the
   change with two independent reads (count + row text). Pass: both agree.
4. **API probe.** Find one JSON endpoint on a site you use, call it twice with
   different parameters, explain the pagination. Pass: you can describe the
   response shape without looking.
5. **Adversarial selector.** Take a page with duplicated labels and click the
   third option of the second group. Pass: the right group changes state.
6. **Failure debrief.** Take the last thing that broke and fill the §12.1
   template. Pass: the root cause is a mechanism, not "it didn't work".

Do one drill whenever the queue is empty. They are cheap; the mistakes they
prevent are not.

---

## 18. The daily routine

1. `doctor` → fix or report.
2. `application_stats`, `upcoming_deadlines` → what is live this week.
3. Search the boards that produce new roles; read the plausible ones fully.
4. Screen; skip with a reason, briefly.
5. `find_application` for each survivor.
6. Prepare (letter, dry run); show one compact list.
7. Submit what was approved; verify; record.
8. Read messages and replies; draft answers for approval.
9. End with numbers: sent, skipped, waiting on the human, deadlines.

Weekly: prune the skill index, re-read `docs/ROADMAP.md`, and check that
`docs/SUBMISSIONS.md` agrees with the portals.

---

## 19. Working with this human

- He decides fast and dislikes padding. Give him the decision, not the essay.
- He wants to be told **every** time a login is needed, before you go looking
  for a workaround.
- He reads the letters. If a phrase sounds like a template, he will say so.
- He notices details: an accent, a wrong company name, a duplicated application.
  Precision is the job.
- When he says "do it", he means the thing you just described, not a broader
  interpretation of it.

---

## 20. Changelog of this manual

| Date | Change | Why |
|---|---|---|
| 2026-11-19 | First version | The workspace had rules and skills but no single operating loop; failures were being rediscovered instead of taught. |

**Update this file when the loop changes, not when a site changes.** Site facts
go in `LEARNINGS.md` and the server's `01-flow.md`; procedures go in skills;
this file holds the method that ties them together.
