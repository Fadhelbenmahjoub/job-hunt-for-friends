# Tunisie Concours — verified behaviour

Verified live on **2026-11-25** unless marked otherwise.

## 1. What the site is

`tunisie-concours.tn` is an **Astro** static site (French `/fr/`, Arabic `/ar/`)
aggregating Tunisian public concours from official sources. It says "7 sources
officielles suivies automatiquement" and links each concours to the original
notice (usually `concours.gov.tn/P1/index31.aspx?id=…`) plus the official PDF.

## 2. Pages and structure (verified)

- List: `GET /fr/concours/` (25 detail links on the page at verification time).
- Detail: `GET /fr/concours/{slug}/` e.g. `/fr/concours/cetec-2026-333/`.
- Cards are `<article data-concours data-gov data-level data-sector data-employer data-deadline data-posted data-positions>`:
  - employer in `<p class="truncate"><bdi>…</bdi></p>`
  - title + href in `<h2><a href="/fr/concours/{slug}/" lang="ar">…</a></h2>`
  - badges `.badge` (Ouvert / Nouveau / Clôturé / À venir)
  - deadline text next to `svg.lucide-calendar-clock`; level next to `svg.lucide-graduation-cap`
  - published in `<time datetime="YYYY-MM-DD">`
- Detail page carries: title, employer, "Date limite : …" or "Date limite non
  précisée", "Consulter l'avis officiel" (external official link), "Aucun lien
  de candidature en ligne", Niveau, Secteur, "Texte de l'avis officiel" (the
  Arabic notice text), "Conditions".

## 3. Traps

- No JSON API. Parsing uses `cheerio` on server-rendered HTML.
- Deadlines are often on the **official notice** (`concours.gov.tn`), not on the
  card — extracted deadlines are heuristic; always verify on the official notice.
- Levels/sectors/governorates are site **codes** (`ingenieur`, `public`, `cetec`) —
  exposed via `list_niveaux`, `list_employers`, `list_gouvernorats`.
- Same concours appears on our other concours servers — use the hub's
  `find_application` before treating it as a new application.

## 4. Tools

`get_site_info`, `list_jobs`, `latest_jobs`, `search_jobs`, `get_job`,
`upcoming_deadlines`, `list_employers`, `list_niveaux`, `list_gouvernorats`.
All read-only; no application form here (links go to official portals).
