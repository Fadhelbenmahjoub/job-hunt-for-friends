# Talents2Germany MCP

Read-only MCP server for the Talents2Germany candidate app
(`candidate.talents2germany.de`). It reads the signed-in candidate profile from
the server-rendered Next.js page using the session's `token` cookie.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Verify the session and return the signed-in account id / job title |
| `get_profile` | Return identity, education, experiences, certificates, achievements, projects and files |

## Session

The `token` cookie lives ONLY in
`work applications\sessions\talents2germany-cookies.json` (loaded via the core's
`cookieFile`), never in this repository. If the session expires, ask the human for
a fresh cookie and update that file.

## Install / test

```powershell
cd "C:\Projects\job-hunt\servers\talents2germany"
npm run build
npm run unit
npm run smoke
```

Health check: `node dist/index.js --health`.

## Notes

- Job search/apply is not implemented: Active Placement is disabled on this
  account, and profile writes are Next.js Server Actions that are not stable to
  replay. See `docs/01-flow.md` for the verified details.
