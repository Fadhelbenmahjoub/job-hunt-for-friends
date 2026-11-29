# Bayt MCP

Browser-backed MCP for **Bayt.com**: authenticated CV/profile editing, job search, Easy Apply and application tracking.

## Why browser-backed

Bayt is protected by Cloudflare Turnstile. Direct HTTP clients are blocked even with cookies. This MCP drives the already-verified controlled Chrome session through the local browser controller on `http://127.0.0.1:7788`.

The user must solve **“Verify you are human”** once in that Chrome window. The MCP does not bypass Cloudflare.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Login state and CV reference |
| `get_api_info` | Route map and flow |
| `get_account` | CV summary + recent applications |
| `get_cv` | CV score, target job, skills, languages, missing sections |
| `get_cv_form` | Inspect a Bayt CV section form |
| `update_cv` | Submit a CV section form |
| `search_jobs` | Keyword/country job search |
| `get_job` | Full JobPosting data and Easy Apply URL |
| `get_apply_form` | Prefilled email, phone, CV choices |
| `apply_job` | Real Easy Apply submission |
| `list_applications` | Application history |

## CV sections

Common `form_name` values:

- `targetJob`
- `personalInformation`
- `experience`
- `education`
- `skills`
- `languagesProfile`
- `certification`
- `hobbies`
- `socialProfiles`
- `contact`
- `experienceSalary`

Workflow:

1. `get_cv_form` returns field names, current values and options.
2. `update_cv` submits the same form with overrides.

Example:

```json
{
  "form_name": "targetJob",
  "fields": {
    "targetJobForm[positionSought]": "Software Engineer",
    "targetJobForm[careerLevel]": "2",
    "targetJobForm[noticePeriod]": "14",
    "targetJobForm[workMode][]": ["0", "1", "2"],
    "targetJobForm[employmentType][]": ["1"]
  }
}
```

## Easy Apply

`apply_job` uses the authenticated CV and prefilled profile:

```json
{
  "job_id": 5507674,
  "cv_id": "12345678",
  "phone_area": "216",
  "phone": "20123456",
  "email": "candidate@example.com"
}
```

It fills the CV selector, submits the form, verifies the confirmation page and writes JSON + TXT receipts to:

```text
C:\Users\<you>\Documents\work applications\receipts\bayt
```

## Requirements

- Browser controller running at `http://127.0.0.1:7788`
- Bayt session already verified in that browser
- Token file `C:\Projects\job-hunt\tools\browser\.token`

## Install

```powershell
cd "C:\Projects\job-hunt\servers\bayt"
npm install
npm run build
node dist/index.js --health
```

## MCP config

```json
{
  "mcp": {
    "bayt": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\bayt\\dist\\index.js"],
      "enabled": true,
      "timeout": 120000
    }
  }
}
```

## Verify

```powershell
npm run verify
```

Runs build, typecheck, unit tests and a read-only live smoke test.
