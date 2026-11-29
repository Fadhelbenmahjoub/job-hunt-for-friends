# emploi-nat-mcp

MCP server for the Tunisian national employment portal (ANETI / PAE).

- Candidate space: `https://inscription.emploi.nat.tn` (Next.js, JWT in the page's
  `localStorage`, data from `https://back-inscription.emploi.nat.tn/v2`).
- Public portal: `https://www.emploi.nat.tn`.

The account lives in the signed-in controlled browser, not in a cookie jar, so
every call drives that browser (the CareerOS pattern). Node's `fetch` cannot reach
either host: the TLS chain does not verify (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`).

## Tools

| Tool | What it does |
|---|---|
| `get_site_info` | Signed-in check, profile validation state, routes |
| `get_profile` | Personal-information block, section list, desired trades with their competences, soft skills, validation status, optional preview |
| `update_profile` | Address / postcode / locality / observations — dry run by default |

## Profile notes

- The candidate profile has **no CV upload**. It is built from sections: personal
  information, studies and diplomas, professional training, languages, soft skills,
  trades and skills. The only file field is the CIN copy (`cin_fichier`).
- Saving the personal-information step runs an invisible captcha from the page, so
  the server never posts to the API: it fills the real form and presses the site's
  own **Continuer**, then reads the API back to prove the change.

## Test

```
npm run build
npm run unit      # offline parsers
npm run smoke     # live read-only, needs the signed-in browser
```
