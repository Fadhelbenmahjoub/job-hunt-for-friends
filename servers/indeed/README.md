# Indeed MCP

Browser-backed MCP for **Indeed**: job search, job detail, pay preference and account reads.

## Why browser-backed

Indeed is Cloudflare/auth protected. Direct HTTP clients are blocked. This MCP drives the already-verified controlled Chrome session at `http://127.0.0.1:7788`.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Login/onboarding state |
| `get_api_info` | Route map and automation limits |
| `get_pay_preference` | Read minimum pay and pay period |
| `set_pay_preference` | Set minimum pay and continue |
| `search_jobs` | Search by keyword/location |
| `get_job` | Job detail by key or URL |
| `list_applications` | My Jobs applications |
| `get_profile` | Profile/settings page |

## Current limitation

Indeed's **apply flow is not automated yet**. It varies by employer (Easy Apply, smart apply, or external company site). The MCP is read-only for job/application data and can update the pay preference.

The enhancement prompt in `CLAUDE_ENHANCEMENT_PROMPT.md` includes the apply-flow work.

## Install

```powershell
cd "C:\Projects\job-hunt\servers\indeed"
npm install
npm run build
node dist/index.js --health
```

## Config

```json
{
  "mcp": {
    "indeed": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\indeed\\dist\\index.js"],
      "enabled": true,
      "timeout": 120000
    }
  }
}
```

## Requirements

- Browser controller running
- Indeed session verified in that browser
- Browser token at `C:\Projects\job-hunt\tools\browser\.token`

## Verify

```powershell
npm run verify
```

Runs build, typecheck, unit tests and a read-only live smoke test.
