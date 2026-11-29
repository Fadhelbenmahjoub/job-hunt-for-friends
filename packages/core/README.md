# job-application-core

Shared runtime for the candidate's six job-application MCP servers. It is a local,
dependency-free ESM package consumed through `file:../core`.

## What it provides

| Module | Purpose |
|---|---|
| `errors` | Typed `AppError` codes and the stable `{ok:false,error}` envelope |
| `text` | Entity decoding, HTML-to-text, Arabic/Latin normalization, safe filenames, SHA-256 |
| `dates` | Africa/Tunis date parsing, deadline status, receipt timestamps |
| `receipts` | JSON + TXT application receipts, hashes, duplicate detection, latest receipts |
| `tracker` | Idempotent rows in `applications/tracker.md` under an MCP-owned section |
| `session` | Cookie-jar loading, required-cookie checks, secret-free session reports |
| `rate` | Concurrency scheduler, retry with backoff |
| `doctor` | File/CV/browser checks and a stable `doctor` report |

## Rules

- Receipts are written to `C:\Users\<you>\Documents\work applications\<portal>-receipts`.
- Tracker writes only append to `## Auto-recorded applications (MCP)`; hand-written
  sections are never modified.
- Duplicate applications are refused by matching `portal + job id/key/url` against
  existing receipts and tracker rows.
- Cookie values are never logged, returned, or written into receipts.

## Usage

```js
import { writeReceipt, appendApplicationRow, findReceiptsForJob } from "job-application-core";
```

Each MCP declares the dependency as `"job-application-core": "file:../core"`.
Because the package ships plain ESM plus `index.d.ts`, no build step is required.

## Verification

```bash
node --test
```

(There are no runtime dependencies; TypeScript consumes `index.d.ts`.)
