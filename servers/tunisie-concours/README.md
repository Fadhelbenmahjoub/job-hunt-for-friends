# Tunisie Concours MCP

Read-only MCP server for **https://tunisie-concours.tn** — Tunisian public-sector
concours with deadline, level, sector, employer and governorate filters. It scrapes
the site's server-rendered HTML (Astro) with `cheerio`.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Site metadata and current open-concours count |
| `list_jobs` | Browse/filter open concours |
| `latest_jobs` | Newest by publication date |
| `search_jobs` | Keyword search |
| `get_job` | Full detail: deadline, official notice URL, official text |
| `upcoming_deadlines` | Deadlines within the next N days |
| `list_employers`, `list_niveaux`, `list_gouvernorats` | Filter code lists |

Both `/fr/` and `/ar/` are supported via the `lang` argument. No login required.

## Test

```powershell
cd "C:\Projects\job-hunt\servers\tunisie-concours"
npm run build
npm run unit
npm run smoke
```

Health check: `node dist/index.js --health`.

Details: `docs/01-flow.md`.
