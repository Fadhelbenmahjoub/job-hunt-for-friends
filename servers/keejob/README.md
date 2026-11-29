# Keejob MCP

Authenticated MCP server for **https://www.keejob.com**: job search, full job details, profile editing, CV/documents and real applications.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Session status and total live jobs |
| `get_api_info` | Keejob route map |
| `get_account` | Profile, CV documents, cover letters and applications |
| `get_profile` | Profile summary, completion and edit links |
| `get_form` | Inspect any profile/document form with current values and options |
| `update_profile` | Submit a profile section form |
| `list_documents` | CVs/documents with IDs and download URLs |
| `upload_document` | Upload a local CV/document; optionally set as main CV |
| `set_main_cv` | Mark an existing document as main CV |
| `list_cover_letters` | Saved cover letters |
| `create_cover_letter` | Create a saved cover letter |
| `search_jobs` | Keyword search |
| `get_job` | Full JobPosting data |
| `apply_job` | Real application with cover letter + CV |
| `favorite_job` | Add/remove a favorite |
| `list_favorites` | Favorite jobs |
| `list_applications` | Application history |

## Authentication

Cookies:

```text
C:\Users\<you>\Documents\work applications\sessions\keejob-cookies.json
```

Expected:

```json
[
  {"name": "sessionid", "value": "..."},
  {"name": "csrftoken", "value": "..."}
]
```

Override with `KEEJOB_COOKIE_FILE`. When the session expires, update the cookie file.

## Profile and CV editing

Use `get_form` for a section, then `update_profile`.

Sections:

- `personal`
- `professional`
- `degree` / `experience` / `language` / `skill`
- `further`
- `document`
- `cover_letter`

Example:

```json
{
  "section": "personal",
  "fields": {
    "first_name": "the candidate",
    "last_name": "<name>",
    "phone_numbers": "216::20123456"
  }
}
```

`get_form` returns every field, its type, current value, options and whether it is required. For checkboxes/radios, use the field value or a boolean.

## CV documents

- `list_documents` shows document IDs.
- `upload_document` uploads a local PDF/DOC and can set it as main CV.
- `set_main_cv` updates the main CV flag.
- Current CV document ID at build time: **1000001** (French full CV).

## Application flow

1. `get_job` checks the job is open and whether the account already applied
   (`applied: true`, detected from "Vous avez déjà postulé"; such offers are not "closed").
2. `apply_job` creates a saved cover letter (max 50-char title) or reuses `cover_letter_id`.
3. It attaches `document_ids` (defaults to the main/French CV).
4. It submits `country`, `region` and `phone`.
5. On success, JSON + TXT receipts are written to:

```text
C:\Users\<you>\Documents\work applications\receipts\keejob
```

6. A normalized row is appended to `applications\tracker.md` under
   `## Auto-recorded applications (MCP)`; hand-written sections are never touched, and a duplicate
   portal + job id is refused.

## Install

```powershell
cd "C:\Projects\job-hunt\servers\keejob"
npm install
npm run build
node dist/index.js --health
```

## MCP config

```json
{
  "mcp": {
    "keejob": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\keejob\\dist\\index.js"],
      "enabled": true,
      "timeout": 60000
    }
  }
}
```

## Safety

- `apply_job` is irreversible.
- Keejob POST forms require both the CSRF token and a same-origin `Referer`; the client sends both.
- The MCP uses the profile email already attached to the Keejob account.
- Cookies are read from the local cookie file and never logged.

## Verify

```powershell
npm run verify
```

Runs build, typecheck, unit tests and a read-only live smoke test.
