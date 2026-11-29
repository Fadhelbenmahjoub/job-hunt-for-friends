# emploi-nat: verified site behaviour

Probed 2026-11-26 with the account signed in, in the controlled browser.

## Two hosts, one platform

| What | URL | Notes |
|---|---|---|
| Candidate space | `https://inscription.emploi.nat.tn` | Next.js (`X-Powered-By: Next.js`), app name "ANETI - PAE" |
| Candidate API | `https://back-inscription.emploi.nat.tn/v2` | JSON, `Authorization: Bearer <jwt>` |
| Public portal | `https://www.emploi.nat.tn` | Apache/PHP, separate session (`PHPSESSID`) |

`inscription...` serves the same landing page signed out and in; the profile is at
`/v4/modules/ce/page-profil` and the editor at
`/v4/modules/ce/page-profil-edit?section=<section>`.

Node's `fetch` fails on both hosts with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` (the chain
is incomplete); `curl` and Chrome work. Hence a browser-driven server.

## Session

- The `cookiesession1` cookie is only the WAF session (it is reissued on every
  response). It does **not** authenticate: a jar with it alone still shows
  "Se connecter".
- The account is a JWT in `localStorage.jwt_info` = `{expiresIn, token}`. Every API
  call needs `Authorization: Bearer <token>`.
- Sign-in page: `/v3/modules/auth/page-login/ce` (CIN + password).
- Signed out is decided from the API answering 401/403 or from `jwt_info` missing,
  never from "no error".

## API surface seen (verified live)

Base: `https://back-inscription.emploi.nat.tn/v2/v3/modules/chercheur-emploi/private`

| Route | Use |
|---|---|
| `GET /profil/preview` | Header summary used by the profile page |
| `GET /profil/info-personnelle` | Personal-information block (address, postcode, CIN file, ...) |
| `GET /profil/menu-inscription` | Sections: `info_perso`, `etude`, `formation`, `langue`, ... with their items |
| `GET /profil/validation-status` | Validation state of the profile |
| `GET /etude/list`, `/langue/list` | Diplomas and languages |
| `GET /v3/modules/referentiel/externe/{delegation,etatcivil,imada,langue,...}` | Reference lists |

`info-personnelle` returns, for this account:
`adresse`, `code_postal`, `localite`, `observation`, `email`, `telephone`,
`date_naissance`, `etatcivil`, `dalegation_naissance`, `dalegation_residence`,
`imada_residence`, `handicap`, `permis`, `cin_fichier`, `isValid`, `updatedAt`.
Delegation, etat civil and imada are Mongo ids from the reference lists.

## Saving

- The editor is a wizard; each step saves when its own **Continuer** is pressed.
  `POST /profil/info-personnelle` is the real save call, and its body includes a
  `token` produced by the page's captcha (`executeAsync()`), so the write is done by
  filling the form and clicking Continuer in the browser — never by posting directly.
- Verified 2026-11-26: changing Adresse / Code Postal / Localité and uploading a CIN
  copy, then pressing Continuer, saved all of it (`updatedAt` moved, `cin_fichier`
  changed to the new `.jpg`, postcode 4070 → 4051).
- The page warns: "Votre profil est validé. Toute modification nécessitera une
  nouvelle validation."

## No CV field

The profile sections are personal information, studies and diplomas, professional
training, languages, soft skills, and trades/skills. The only file field is
**Copie de la CIN** (`cin_fichier`, image or PDF). There is no CV upload; the portal
builds a profile, and `EXPORT_CV_*` routes are employer-side exports of candidate
CVs.

## Form details worth keeping

- Ant Design inputs and selects; values must be set through the native setter plus
  `input`/`change` events, or React ignores them.
- Field labels carry a `*`; the address block is `Adresse*`, `Code Postal*`,
  `Localité*`, `Observations`.
- The file input accepts `image/*,.pdf` and is hidden behind the "Copie de la CIN"
  picker; `setFiles` works on `input[type=file]`.

## Desired trades and soft skills (verified 2026-11-26)

The Service Accompagnement entry in the sidebar opens `https://diagnostic.emploi.nat.tn/en/ce`
("Questionnaire de positionnement"). It refuses to start until the profile answers
"Savez-vous quels métiers vous souhaitez exercer ?" (`section=metiers_competences`)
and an "emploi souhaité" exists.

Endpoints (base `back-inscription.emploi.nat.tn/v2/v3/modules/chercheur-emploi/private`):

| Route | Use |
|---|---|
| `GET /metier/emploi` | the desired trades; answers `{ data: [[ {...} ]] }` |
| `POST /metier/create/emploi` | create one (JSON body, see shape below) |
| `POST /metier/update/emploi`, `/metier/delete/emploi` | update / delete |
| `GET /metier/soft-skills` | the account's soft-skill ids |
| `POST /metier/create/soft-skills` | add one |
| `GET /v3/modules/intra-module-v1/private/competence/select?type=savoir_etre` | soft-skill catalogue (`{value,key}`) |
| `GET /v3/modules/intra-module-v1/private/appellation?limit=5000&page=1` | all 4,481 appellations |
| `GET /v3/modules/intra-module-v1/private/metier-competence/?code_metier=<parentCode>&type=savoir_faire|savoir` | the competences of a métier family |

Saved record shape (what `create/emploi` expects):

```json
{
  "appellation_id": "…", "appellation_code": "21868", "appellation_label": "Développeur IA",
  "appellation_parentCode": "T1401",
  "competence_savoir_faire_ids": ["…"], "competence_savoir_faire_labels": ["…"],
  "competence_savoir_ids": ["…"], "competence_savoir_labels": ["…"],
  "competence_numerique_ids": [], "competence_numerique_labels": []
}
```

### Traps

- The add-métier dialog is an Ant Design multi-select that **does not filter on
  typing** and whose option elements carry the id in `textContent` and the label in
  `aria-label`; clicking an option by id is unreliable (ids shift between renders)
  and keyboard `ArrowDown`+`Enter` picks by position. Driving it produced the wrong
  competences twice. The reliable path is the API above, after reading the
  appellation and competence ids from the same endpoints the page uses.
- `Soumettre pour validation` refuses with "Profil incomplet — Au minimum 1
  savoir-être requis" when the soft-skills section is empty. Add at least one first.
- A validated profile that changes needs a new validation: after submitting,
  `validation-status` answers `profil_valide: false, waiting_validation: true`.

### State saved for this account (2026-11-26)

- Desired trades: 21774 *Développeur(euse) backend / frontend*, 21868 *Développeur IA*,
  21769 *Développeur(euse) cloud* — each with 2 savoir-faire and 2 savoirs.
- Soft skills: Organisation et gestion des priorités, Rigueur et précision,
  Résolution de problèmes, Travail d'équipe.
- Validation requested; the confirmation says the request was sent to the ANETI adviser.
