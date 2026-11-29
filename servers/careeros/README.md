# CareerOS MCP

Search the CareerOS job board (app.thecareeros.com), read jobs, and keep its
application tracker. CareerOS does not take applications itself: each job points
to an employer page or an email address.

Login: none stored. The server works through the signed-in page of the
controlled browser (`npm run browser`, then sign in to CareerOS in that window).
Site behaviour: [docs/01-flow.md](docs/01-flow.md).

| Tool | Does | Writes |
|---|---|---|
| `get_site_info` | signed-in account, how the server works | no |
| `get_profile` | profile summary, sections, completeness, visibility | no |
| `search_jobs` | 20 jobs per page with filters | no |
| `get_job` | full description and how to apply | no |
| `list_tracker` | tracker board entries | no |
| `save_job` | add or remove a job on the tracker | tracker only |
| `mark_applied` | mark a job applied on the tracker | tracker only |

```powershell
cd C:\Projects\job-hunt
npm run check -- careeros
npm run check:live -- careeros     # needs the controlled browser, signed in
npm run call -- servers/careeros search_jobs '{"query":"react","work_mode":"Remote"}'
```
