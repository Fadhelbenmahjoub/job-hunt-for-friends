---
name: browser-isolation
description: Keep a filled application alive while other MCP servers use the controlled Chrome; covers per-tab applies, the live tab list, and stale server processes.
---

## When to use

Any time two browser-driven servers (bayt, indeed, careeros, emploitunisie,
tunisiefreelance, hub external_apply) are used in the same session, or a form
"disappears" between calls.

## Prerequisites

- Browser controller running (`npm run browser`), token file present.
- The server you call built after 2026-11-18 (per-tab + live tab list).

## Steps

1. Ask the controller for `GET /state`; trust `tabs` over any earlier memory.
2. Start every application with `external_apply` **without** `continue_tab` so it
   opens its own tab.
3. To resume after a captcha, use `submit_only: true` (it never navigates), or
   `continue_tab: true` (fills only what is empty).
4. Before submitting, confirm the active tab index is the application tab.
5. After changing server code, restart the client or verify with
   `npm run call -- servers/<site> <tool> '{...}'` — a running MCP keeps the old
   build and will look like a broken fix.

## Verification

- `GET /tabs` still lists the application tab after unrelated tool calls.
- The tab whose form you filled shows the same values.

## Pitfalls

- Bayt used to navigate whatever tab was active; `ensureBayt` now stays on Bayt
  or opens its own tab. Older builds do not — that was the tab-wiping bug.
- The controller's tab array once kept closed pages, so `/tabs` hid real tabs.
  Since the fix the list is derived from `context.pages()` on every call.
- Closing the controller restarts Chrome and loses tabs; the login survives in the
  persistent profile, the filled forms do not.
