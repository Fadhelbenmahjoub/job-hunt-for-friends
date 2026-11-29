# freelancermap MCP

Search international freelance and contract projects on freelancermap.com, read
them in full, manage the watchlist, read and answer recruiter messages, and
apply with a cover letter.

Login: session cookies in `sessions\freelancermap-cookies.json` (private data
folder). Site behaviour: [docs/01-flow.md](docs/01-flow.md).

| Tool | Does | Writes |
|---|---|---|
| `get_site_info` | session, membership, application quota, routes | no |
| `get_account` | account and profile summary | no |
| `search_projects` | 22 projects per page with filters | no |
| `get_project` | full description, skills, contact, whether it can be applied to | no |
| `list_saved_projects` | watchlist | no |
| `save_project` | add to the watchlist | yes |
| `list_messages`, `get_message` | mailbox | no |
| `reply_message` | answer a recruiter (dry run by default) | yes |
| `apply_project` | apply with a cover letter (dry run by default) | yes |

```powershell
cd C:\Projects\job-hunt
npm run check -- freelancermap        # build, typecheck, unit tests
npm run check:live -- freelancermap   # plus the read-only live smoke test
npm run call -- servers/freelancermap search_projects '{"query":"react","remote":"remote"}'
```

The write tools were built from the site's own code and are confirmed after
sending by re-reading the site, but none has been submitted for real yet. See
`docs\ROADMAP.md` in the workspace.
