# remoteboards-mcp

Read-only MCP server that searches the free public remote-job APIs in one call:

| Board | What it is good for |
|---|---|
| Himalayas | Lists the exact countries a job accepts, so eligibility for Tunisia is reliable. |
| Jobicy | Last 7 days, with the board's own "who may apply" geography. |
| Remote OK | Developer-heavy, tag based, salaries often missing. |
| Arbeitnow | Germany and Europe; mostly on-site, a work visa is usually needed. |

No login, no cookies, nothing is written. A posting is only a lead. `apply_url` is the board's listing page, not the
employer's form: click its Apply button to reach the employer's own page (Himalayas shows a Cloudflare check that
only a human can pass), then give that URL to the hub's `external_apply` (dry run first) and record the result with
`record_application`.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | The four boards, what each is good for, and the attribution each asks for. |
| `search_jobs` | One search over all boards (or `sources`): newest first, de-duplicated, whole-word keyword match, jobs that exclude Tunisia hidden unless `include_ineligible`. One failing board shows up in `sources`, not as an error. |
| `get_job` | Full description and apply link for an `id` from `search_jobs`. |

`eligible_for_tunisia`: `true` = worldwide or lists Tunisia; `false` = the board's own country list leaves Tunisia
out; `null` = the posting does not say, so read it.

## Rules the boards set

Link back to the board and say where the job came from (the tool output carries an `attribution` line). Do not
poll: results are cached for 10 minutes here, and Himalayas itself refreshes only daily. Remotive is not used: most
of its feed is behind a paywall.

## Test

```
npm run check -- remoteboards         # build, typecheck, unit
npm run check:live -- remoteboards    # live, read-only smoke test
node dist/index.js --health           # which boards answer right now
```

See `docs/01-flow.md` for the verified behaviour of each feed.
