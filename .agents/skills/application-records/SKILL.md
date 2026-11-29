---
name: application-records
description: Record a submission truthfully with a receipt, a tracker row and a docs/SUBMISSIONS.md line, including how to handle duplicates and unconfirmed sends.
---

## When to use

Immediately after any application is really submitted (portal, employer site or
email), and when reconciling a portal that shows an application you have no
receipt for.

## Prerequisites

- Hub `record_application` for channels `email`, `direct`, `public-sector`.
- Portal servers write their own receipts; do not double-record those.

## Steps

1. Confirm the submission from the site itself (applied flag, success dialog) or
   from a confirmation email. A timeout is not proof, and neither is a closed form.
2. Portal server recorded it → skip to step 4.
3. Else `record_application` with channel, company, title, url, `reference`
   (registration/dossier/confirmation number), documents, `applied_at` in UTC
   (`…Z`, not a local offset), and a note that says how it was confirmed.
   The tool writes the JSON + TXT receipt and appends the tracker row itself:
   never hand-write a row in the auto-recorded table.
   If a portal confirmation PDF was already saved under `receipts/<portal>/`,
   it is itself a receipt (`receipt_type: document`) and the tool refuses with
   `ALREADY_APPLIED`: pass `allow_duplicate: true` and say in the note that this
   is the same single submission. The hub then keeps the JSON canonical and
   attaches the PDF to it as `evidence` — one application, one record.
4. Append one row to `docs/SUBMISSIONS.md` (date, portal, company, role, id,
   status) for **every** real submission, including portal ones: `apply_job` and
   `apply_project` write the receipt and tracker row but not this log. Never edit
   or delete a past row; append as bytes so an old invalid byte elsewhere in the
   file is not rewritten (2026-11-23, line 36).
5. If a portal shows an application with no receipt, run the hub's
   `observe_portal_applications` before claiming anything. It pairs site rows with
   direct back-fills whose reference is `<portal>:<id>`, a bare site id, or whose URL
   points at that portal. Its `unrecorded` list is a candidate list, not proof: run
   `find_application` on each row before recording, because an existing receipt may
   cover the same job id under a different URL slug or title (Globex 2075290). Never
   write a second receipt for an application that is already recorded.

`find_application` also reads the hand-written tracker summary table and returns
those rows as `portal: "tracker"` (verified 2026-11-25). So an older public-sector
application that has a tracker row and no receipt (a bank, OTD, ...) now answers
`already_applied: true`; do not re-apply and do not record it again.

## Verification

- `list_applications` finds the new receipt; a PDF + JSON pair for one submission
  shows as one record with the PDF in `evidence`.
- `application_stats` count moves by one per submission, not per file.
- The `docs/SUBMISSIONS.md` row says the same date and id.
- A running MCP client keeps the old build: verify with
  `npm run call -- servers/hub <tool> …` after a hub code change.

## Pitfalls

- Never delete a receipt, even a wrong one: write a `withdrawn (…)` row instead.
  Deleting evidence lost the Tanit Web confirmation on 2026-11-18.
- Statuses that start with `withdrawn` or contain `confirmation not captured` do
  not block a retry; a plain `submitted` does.
- Bayt Easy Apply sends no per-application email; the portal list is the proof.
  TanitJobs and Keejob are the same.
- One row per submission, not per attempt: two clicks that produced one site entry
  are one row with a note.
- A wrong `applied_at` is corrected with an appended note (tracker detail bullet or
  a correcting row), never by rewriting the receipt. Cross-check the time against
  the portal PDF's file time or the success page, in UTC (CGA, 2026-11-23).
