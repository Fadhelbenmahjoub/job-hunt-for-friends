# INS MCP

Read-only MCP server for **https://concours.ins.tn** (Institut National de la Statistique concours portal).

It lists the concours plans currently open on the portal and returns details (title, required diploma, number of plans, official journal reference) plus the registration URL for each.

Applying is not this server's job: registration happens on the portal (multi-step form with email OTP verification). Use the returned `url` to register, then record the application with the hub's `record_application` (channel: public-sector).

## Tools

| Tool | Purpose |
|---|---|
| `list_plans` | Open plans on the portal (code, title, registration URL) |
| `get_plan` | Details for one plan by code (e.g. `ING_INFO_2026`) |

## Install

```powershell
cd "C:\Projects\job-hunt\servers\ins"
npm install
npm run build
```

## Health check

```powershell
node dist/index.js --health
```

## Tests

```powershell
npm run unit    # offline
npm run smoke   # live, read-only
```

## Notes

- The portal has no public API; this server scrapes server-rendered HTML.
- Registration requires a CIN, email OTP verification, and a password-less account created automatically. Bot checks (OTP) are done by the human in the browser.
- Detailed site behaviour: `docs/01-flow.md`.