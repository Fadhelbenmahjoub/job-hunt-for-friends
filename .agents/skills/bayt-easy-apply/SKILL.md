---
name: bayt-easy-apply
description: Apply to a Bayt job that uses Bayt's own form (Easy Apply), including the hidden CV dropdown and the external hand-off case.
---

## When to use

`bayt.apply_job` for a job whose apply form is Bayt's own, or
`bayt.resolve_apply_targets` when you do not know whether a job is Easy Apply.

## Prerequisites

- Bayt signed in: `bayt get_site_info` must return `logged_in: true`.
- A primary CV on the account (reference `CV12345678` at the time of writing).
- Fresh build: run through `npm run call` if the MCP session predates the build.

## Steps

1. Dedupe first: hub `find_application` with company + title + job id.
2. Resolve the target: `bayt resolve_apply_targets { job_ids: [...] }`.
   - `easy_apply` → continue.
   - `external` → stop; use the hub's `external_apply` on `employer_url`.
   - `unknown` → the form is gone; skip.
3. Apply: `bayt apply_job { job_id }`. The server picks the primary CV when the
   select is unset and sets the hidden native select itself.
   Bayt may then show its Job Questionnaire instead of a confirmation: pass
   `answers` as `[{question_contains, answer}]`, in the questionnaire's order when
   the labels are the generic "Additional questions". Unanswered questions raise
   `MISSING_ANSWERS` listing them; the answers used come back as
   `questionnaire_answers` (verified 2026-11-25, positional fallback not yet met live).
4. Confirm in the portal: `bayt list_applications` must list the job with a date.
   The job page showing "Applied" is a second, weaker signal.

## Verification

- `list_applications` contains the job → record nothing (the server wrote the
  receipt). It does **not** → the submission is unconfirmed, do not claim it.
- `SESSION_EXPIRED` from `list_applications` means the session died, not that
  there are zero applications.

## Pitfalls

- An empty `cv_id` in the form is normal; it means "Select a CV *", not "no CV".
- The CV select is hidden behind Bayt's searchable widget; `selectOption` never
  works, and the server sets it via `evaluate` instead.
- `external: false` in a search card is a hint, not a fact; always resolve.
- `get_apply_form` on a job you already applied to answers `ALREADY_APPLIED`
  (since 2026-11-25), and a closed one `JOB_CLOSED`; a fixed job id in a script
  ages into one of those, so pick a listing from a fresh search instead.
- Bayt cannot be read over plain HTTP (403 even with session cookies), so never
  try to replace the browser with `fetch`.
