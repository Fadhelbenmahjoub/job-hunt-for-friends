# Indeed: verified site behaviour

Everything below was observed with the signed-in account in the controlled Chrome,
unless marked otherwise.

## Session

- Indeed cannot be read over plain HTTP: every call goes through the browser
  controller (`createBrowserClient`, one shared tab).
- Signed out is detected from the page text (`sign in` / `log in`) and from
  `get_site_info`, which now reads the profile host.

## Hosts

| What | URL | Notes |
|---|---|---|
| Search and job pages | `https://www.indeed.com/jobs`, `/viewjob?jk=<key>` | job keys are the `jk` query parameter |
| Applications | `https://www.indeed.com/applied` | "My jobs" list |
| Saved jobs | `https://www.indeed.com/saved` | |
| **Profile (resume + preferences)** | `https://profile.indeed.com/` | two tabs: Resume, Preferences |
| **Onboarding answers** | `https://profile.indeed.com/preferences` | read them here, not in the wizard |

`https://www.indeed.com/settings`, `/profile`, `/resume` and
`/personal-information` all answer 404 ("We can't find this page"). Before
2026-11-25 `PATHS.profile` pointed at `/settings`, so `get_profile` always
returned that 404 page.

## Onboarding

`/onboarding/<step>` is a staged wizard that writes the profile and ends on a
"Loading: Matching you with jobs" screen that redirects to the home page.

Steps seen on 2026-11-25, with the answers saved:

| Step | Answer |
|---|---|
| `/onboarding/pay` | Minimum base pay, saved as **$X per month** |
| `/onboarding/job-types` | Contract, Full-time (Part-time and Temporary cleared, Internship no) |
| `/onboarding/desired-job` | Full-Stack Software Engineer \| Backend & AI Engineering, DevOps Engineer, Backend Engineer, Software Engineer |
| `/onboarding/general-work-areas` | Tech support or information technology services |
| `/onboarding/general-1-skills` | Agile, APIs, CI/CD, Computer science, DevOps, Git, Linux, Python, Scripting, SDLC, Software development, SQL |
| `/onboarding/general-2-credentials` | none (no IT certification held) |
| `/onboarding/general-3-education` | Master's degree (the engineering diploma is Bac+5) |

Two quirks worth keeping:

- After onboarding is finished, **visiting `/onboarding/pay` reopens the wizard
  at "8% complete" with an empty field**. Reading the pay from there reports
  `null` while the saved answer is intact. `get_pay_preference` now reads
  `profile.indeed.com/preferences` instead.
- The preferences tab paints in stages (job titles first, availability last) and
  the options are `div[role=checkbox]` with `aria-checked`, updated
  asynchronously: click one, wait, re-query. A captured node list goes stale
  after the first click.
- "Add another" job-title input can be covered by a title chip; a plain click is
  intercepted. Click it with JS, fill the new empty input, press Enter to commit.

## Preferences page

```
Job titles            (one per line)
Minimum base pay      $1,500 per month
Commute               Remote
Job types             Contract, Full-time
Work areas            ...
Availability          I'm available to start immediately
```

`parsePreferencesText` reads it by section from the page text; the older
`parsePayPage` still parses the onboarding step's HTML and is only useful while
onboarding is unfinished.

## Applying

`apply_job` uses Indeed smart apply on the job page. The account had 1 recorded
application at the time of writing. The pay preference and onboarding are what
used to block it (`NEEDS_ONBOARDING` at 8 %); onboarding is now complete.
