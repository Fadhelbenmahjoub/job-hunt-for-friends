---
name: zoho-recruit-apply
description: Fill and submit a Zoho Recruit or FreshTeam application (Tanit Web, Kaoun, Expertise) including the reveal link, cx-prop-label fields and the success dialog.
---

## When to use

The apply URL contains `zohorecruit.com`, `freshteam.com`, or a Bayt job hands off
to one of those.

## Prerequisites

- The hub's `external_apply` (it drives the shared form driver).
- Resume preset: `english` or `french`.

## Steps

1. `external_apply` with `dry_run: true`. Do **not** pass `continue_tab` on the
   first call; let it open its own tab.
2. Read the result. `filled: 0` and many `missing` entries mean the labels were
   not recognised; check the page, do not guess answers.
3. Fill gaps with `external_apply` + `continue_tab: true` and the exact answers.
   Zoho labels come from `cx-prop-label`, so answer keys are the visible labels
   ("First Name", "Last Name"), not the input names.
4. If the result is `needs_captcha`, the human solves the widget in that tab.
   Then call again with `submit_only: true`.
5. Verify: the page must show the modal **"Success! Thank you. We will get back to
   you soon…"**. A return to the job view alone is not proof.

## Verification

- The success dialog is visible in the page text.
- Zoho often sends no email; the dialog is the primary evidence.
- Only then record with the hub (channel `direct`).

## Pitfalls

- The submit button sits under `.alertFreezeLayer` (a `lyte-wormhole` overlay);
  a Playwright click times out even though the button is "visible".
- Zoho machines the word "captcha" into the page for an invisible reCAPTCHA; do
  not treat the bare word as a challenge. Use the driver's `captcha` flag.
- A form that disappears without a dialog is ambiguous: report `submit_no_effect`
  and have the human press the button; never invent a submission.
- Upload the CV only to the Resume slot — the "autofill from resume" input must
  stay empty, and Photo goes to the photo field (`profile-photo.JPG`).
