# Emploi Tunisie Travail — API discovery

Verified: 2026-11-14

## Platform

- Site: `https://emploi-tunisie-travail.com`
- CMS: WordPress
- REST API base: `https://emploi-tunisie-travail.com/wp-json`
- Namespaces: `oembed/1.0`, `akismet/v1`, `google-site-kit/v1`, `wp/v2`, `wp-site-health/v1`, `wp-block-editor/v1`
- Total posts at discovery: **97,495**
- Category count: **29**

## Key endpoints

| Endpoint | Purpose |
|---|---|
| `GET /wp-json/wp/v2/posts` | List/search job announcements |
| `GET /wp-json/wp/v2/posts/{id}` | Full post |
| `GET /wp-json/wp/v2/categories` | Categories and counts |
| `GET /wp-json/wp/v2/tags` | Tags |
| `GET /wp-json/wp/v2/pages` | Static pages |
| `GET /wp-json/wp/v2/media` | Media |
| `GET /wp-json/wp/v2/search` | Cross-type search |

## Post query parameters

- `page` (1-based)
- `per_page` (max **100**)
- `search` (title + excerpt + content)
- `categories`, `categories_exclude`
- `tags`, `tags_exclude`
- `after`, `before` (ISO 8601)
- `order` (`asc`/`desc`)
- `orderby` (`date`, `relevance`, `id`, `title`, `slug`, etc.)
- `slug`
- `include`, `exclude`
- `_fields` to reduce payload
- `_embed` for featured media, author and terms

Totals are returned in:

- `X-WP-Total`
- `X-WP-TotalPages`

## Job categories

| ID | Name | Slug | Count |
|---:|---|---|---:|
| 52 | Informatique / Multimédia Télécoms / Réseaux | `informatique` | 15,029 |
| 72 | Concours Fonction Publiques | `concours-fonction-publiques` | 497 |
| 1 | Offres d'emploi à l'étranger | `offres-demploi-a-letranger` | 1,370 |
| 115 | Offres de Stages / PFE | `offres-de-stages-pfe` | 454 |
| 9110 | Offres variées | `offres-variees` | 487 |
| 67 | Banque / Assurances / Finance | `banque-assurances-finance` | 2,287 |
| 58 | Ingénierie / Industrie / Production | `industrie-production` | 12,589 |
| 56 | Administration / Secrétariat / Direction | `administration` | 7,846 |
| 53 | Commercial / Vente / Distribution | `commercial` | 10,652 |
| 54 | Call Center | `call-center` | 6,604 |
| 55 | Marketing / Publicité / Communication | `marketing` | 5,297 |
| 69 | Comptabilité / Gestion Finance / Audit | `comptabilite` | 6,062 |
| 65 | Santé / Paramédical | `sante` | 3,010 |
| 63 | Enseignement / Formation | `enseignement-formation` | 2,619 |
| 59 | Tourisme / Hôtellerie / Restauration | `tourisme-hotellerie-restauration` | 2,850 |
| 57 | Textile / Styliste / Modéliste | `textile-styliste` | 984 |
| 60 | Achats / Logistique | `achat-logistique` | 2,240 |
| 61 | Maintenance / Qualité | `maintenance-qualite` | 2,216 |
| 62 | RH / Social / Juridique | `ressources-humaines-social-juridique` | 2,293 |
| 64 | Électronique | `electronique` | 1,903 |
| 66 | Conseil / Étude | `conseil-etude` | 1,767 |
| 68 | Architecture / Immobilier | `architecture-immobilier` | 4,519 |
| 70 | Automobile | `automobile` | 2,292 |
| 71 | Vendeurs / Ouvrier / Chauffeur | `vendeur-ouvrier` | 812 |

News/archive categories excluded by default:

- 114 Actualités emploi
- 13622 Actualités Tunisie
- 9111 Entreprises à la une
- 74 Résultats Concours
- 16228 Ramadan 2023
- 6773 Tunisie Radio
- 547 Imprimés et documents à télécharger

## Data shape

Posts include:

- `id`, `date`, `modified`, `slug`, `link`
- `title.rendered`, `excerpt.rendered`, `content.rendered`
- `categories` (IDs), `tags` (IDs)
- `featured_media`
- `meta` (currently only `footnotes`)
- `_embedded` when requested

There are no custom job meta fields in REST; deadlines and job details are in the content/title.

## Deadline patterns observed

- `آخر أجل 25 نوفمبر: ...`
- `آخر أجل للتسجيل 24 نوفمبر 2026`
- `آخر أجل يوم 3 نوفمبر 2026`
- `date limite : 30/11/2026`
- `غلق الترشح يوم 30 نوفمبر 2026`

The MCP parses these near deadline keywords and returns:

```json
{
  "iso": "2026-11-30",
  "label": "30 نوفمبر 2026",
  "source": "title"
}
```

## Limits

- `per_page` maximum is 100.
- Deep pagination is possible but expensive; prefer search/category filters.
- Cloudflare may rate-limit aggressive requests; the client uses concurrency 4 and a 120 ms gap.
