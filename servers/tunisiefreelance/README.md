# Tunisie Freelance MCP

Search the Tunisian freelance marketplace (tunisiefreelance.tn), read jobs, and
send proposals. Searching and reading need no login. Account and apply calls run
inside the signed-in controlled browser, because the site's refresh cookie is
single-use. Read [docs/01-flow.md](docs/01-flow.md) before touching auth.

| Tool | Does | Login | Writes |
|---|---|---|---|
| `get_site_info` | account state and rules | optional | no |
| `search_jobs` | board search with `search` and `category` | no | no |
| `get_job` | full description, screening questions, client history | no | no |
| `get_account` | the signed-in user | yes | no |
| `list_applications` | your proposals | yes | no |
| `save_job` | bookmark a job | yes | yes |
| `apply_job` | send a proposal (dry run by default, spends units) | yes | yes |

```powershell
cd C:\Projects\job-hunt
npm run check -- tunisiefreelance
npm run call -- servers/tunisiefreelance search_jobs '{"search":"react","category":"web-development"}'
```

`apply_job` needs a rate and a delivery time from the human; it never invents them.
Not yet submitted for real: see `docs\ROADMAP.md`.
