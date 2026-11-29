# TanitJobs MCP

Authenticated MCP server for **https://www.tanitjobs.com**: job search, full job details, account/CV inspection, real applications and saved jobs.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Session status and total live jobs |
| `get_api_info` | Routes, apply flow and limits |
| `get_account` | Profile, CV/resume, application count, recent applications |
| `list_applications` | Full application history and status |
| `search_jobs` | Keyword/location search with pagination |
| `latest_jobs` | Latest listings |
| `get_job` | Full JobPosting data, description, expiry, applied state |
| `get_apply_form` | Prefilled name/email/phone, CV list and employer screening questions |
| `apply_job` | Submit a real application with cover letter and existing CV |
| `save_job` | Save/unsave a listing |
| `list_saved_jobs` | List saved listings |
| `get_resume` | Experience and education lists of the on-site resume |
| `set_resume_experience` | Replace the whole experience list (dry run by default, backup, read-back check) |
| `set_resume_education` | Replace the whole education list (same safeguards) |

## Authentication

The MCP uses TanitJobs session cookies from:

```text
C:\Users\<you>\Documents\work applications\sessions\tanitjobs-cookies.json
```

Expected format:

```json
[
  {"name": "PHPSESSID", "value": "..."},
  {"name": "session_key", "value": "..."}
]
```

Override with `TANITJOBS_COOKIE_FILE` if needed. When the session expires, the MCP returns `SESSION_EXPIRED`; update the cookie file.

## Apply flow

1. `get_job` checks the listing is active and not already applied.
2. `get_apply_form` reads the prefilled profile data, CV options and employer questions.
3. `apply_job` posts multipart form data to `/apply-now/`.
4. The MCP uses the **profile email from the apply form** by default, avoiding manual typos.
5. On success, it writes JSON + TXT receipts to:

```text
C:\Users\<you>\Documents\work applications\receipts\tanitjobs
```

6. A normalized row is appended to `applications\tracker.md` under
   `## Auto-recorded applications (MCP)`; hand-written sections are never touched, and a duplicate
   portal + job id is refused.

## Employer screening questions

Some listings require `answer[...]` fields. `get_apply_form` returns them as `questions`.
Pass answers to `apply_job`:

```json
{
  "job_id": 2057033,
  "comments": "Cover letter...",
  "answers": {
    "answer[193]": "Oui, ...",
    "answer[194]": "Oui, ..."
  }
}
```

If a required answer is missing, the MCP refuses to submit and returns the question labels.

## Install

```powershell
cd "C:\Projects\job-hunt\servers\tanitjobs"
npm install
npm run build
node dist/index.js --health
```

## MCP config

```json
{
  "mcp": {
    "tanitjobs": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\tanitjobs\\dist\\index.js"],
      "enabled": true,
      "timeout": 60000
    }
  }
}
```

## Safety

- `apply_job` submits a **real** application and cannot be undone from the site.
- The MCP never overrides the profile email unless the apply form itself changes it.
- Session cookies are read from the local file and never logged.
- Search and apply requests are throttled (2 concurrent, 250 ms gap).

## Verify

```powershell
npm run verify
```

Runs build, typecheck, unit tests and a live MCP smoke test (read-only; no application submission).
