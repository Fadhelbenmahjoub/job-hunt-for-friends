# Emploi Tunisie Travail MCP

Read-only MCP server for **https://emploi-tunisie-travail.com**, built on the site's WordPress REST API.

It exposes Tunisian job offers, public-sector concours, recruitment announcements, categories, tags and static pages, with normalized cards and heuristic deadline extraction.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Site metadata, total posts, category count |
| `get_api_info` | WordPress endpoints and query parameters |
| `list_jobs` | Browse jobs by category, keyword, date and status |
| `latest_jobs` | Newest announcements |
| `search_jobs` | Full-text search across titles, excerpts and bodies |
| `search_full_text` | Alias focused on body-text search |
| `get_job` | Full announcement by ID, slug or URL |
| `upcoming_deadlines` | Deadlines in the next N days |
| `list_categories` | Category IDs, slugs and counts |
| `resolve_category` | Resolve a label/alias to a category |
| `list_tags` | Most-used tags |
| `list_pages` | Static WordPress pages |
| `get_page` | Static page by ID, slug or URL |

## Install

```powershell
cd "C:\Projects\job-hunt\servers\emploi-tunisie-travail"
npm install
npm run build
```

## Health check

```powershell
node dist/index.js --health
```

## MCP config

Add to `kilo.json`:

```json
{
  "mcp": {
    "emploi-tunisie": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\emploi-tunisie-travail\\dist\\index.js"],
      "enabled": true,
      "timeout": 60000
    }
  }
}
```

## Examples

Search IT jobs:

```json
{
  "query": "développeur",
  "category": "informatique",
  "limit": 10
}
```

Latest IT posts:

```json
{
  "category": "informatique",
  "limit": 10
}
```

Full announcement:

```json
{
  "id": 180591,
  "include_html": false
}
```

Upcoming deadlines:

```json
{
  "days": 30,
  "category": "concours",
  "limit": 20
}
```

## API notes

- Base: `https://emploi-tunisie-travail.com/wp-json`
- Posts: `/wp/v2/posts`
- Max `per_page`: **100**
- Search covers title, excerpt and content.
- `X-WP-Total` and `X-WP-TotalPages` headers give totals.
- `categories_exclude` excludes news/archive categories by default.
- The site currently has ~97k posts.

## Deadline extraction

Deadlines are parsed from titles, excerpts and bodies around keywords such as:

- `آخر أجل` / `أخر أجل`
- `غلق الترشح` / `غلق التسجيل`
- `date limite` / `au plus tard` / `clôture`

Always verify the deadline on the official announcement. The MCP returns `deadline`, `status` and `days_remaining`.

## Verify

```powershell
npm run verify
```

This runs build, typecheck, unit tests and a live MCP smoke test.
