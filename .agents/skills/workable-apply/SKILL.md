---
name: workable-apply
description: Apply on jobs.workable.com, which opens the form in an in-page drawer and renders some questions as custom listboxes.
---

## When to use

A Bayt or remote-board lead resolves to `jobs.workable.com`.

## Prerequisites

- Hub `external_apply`.
- The site's own feedback widget must be ignored (the driver does this since
  2026-11-18).

## Steps

1. Open the job URL in its own tab.
2. Click **Apply now** — the form opens in a drawer on the same page.
3. `external_apply` with `continue_tab: true`, `dry_run: true`, and answers keyed
   by the visible labels.
4. Read `missing`. Workable renders Salary, Notice period, Gender and English
   level as custom widgets; `select` values do not apply.
5. Fill the text fields via the driver, then confirm the custom widgets by hand in
   the tab. Never guess a salary, notice period or residency answer.
6. Submit in the tab; Workable always emails a confirmation from
   `*@workable-mail.com` or the employer domain.

## Verification

- The inbox (Composio, Live/Outlook account) receives a Workable confirmation.
- No email → treat as not submitted and check the drawer state before retrying.

## Pitfalls

- The first "Apply now" click may land on the wrong tab if several job pages are
  open; check `state.activeIndex` before filling.
- A rating widget ("How was your experience on this website today?") is not an
  application field; if it appears in `missing`, the snapshot is wrong.
- `apply.workable.com/<slug>/` uses the employer slug, not the display name;
  guessing it produces `not_found=true`.
