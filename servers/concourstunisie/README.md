# Concours Tunisie MCP

Read-only MCP server for **https://concourstunisie.com**, built on the site's
public WordPress REST API.

It exposes Tunisian concours (مناظرات) and recruitment announcements —
ministries, state companies, banks, municipalities, private-sector posts and
past results — as normalised cards with an extracted registration deadline, the
government registration links and the attached PDF notices.

Applying is not this server's job: the site has no application form. Every post
links to the ministry or employer portal where registration actually happens, so
applications go through the hub's `external_apply`.

## Tools

| Tool | Purpose |
|---|---|
| `get_site_info` | Site title, description, total posts, category count, namespaces |
| `get_api_info` | WordPress endpoints and query parameters |
| `list_jobs` | Browse by category, keyword, date and deadline status |
| `latest_jobs` | Newest announcements |
| `search_jobs` | Keyword search over title, excerpt and body |
| `search_full_text` | Search focused on body text |
| `get_job` | One announcement: full text, deadline, apply links, attachments |
| `upcoming_deadlines` | Announcements whose deadline falls in the next N days |
| `list_categories` | Category IDs, names and counts (~800 of them) |
| `resolve_category` | Resolve a name, slug or alias to a category |
| `list_tags` | Most-used tags |
| `list_pages` | The 18 static and legal pages |
| `get_page` | One static page by ID, slug or URL |

## Search tips

The site is Arabic. `search_jobs` needs Arabic words for good recall:

- `إعلامية` — IT / informatics (190 posts)
- `مهندس` — engineer
- `مناظرة` — concours
- `انتداب` — recruitment
- `بنك` — bank

French and English match too, but far less often.

## Install

```powershell
cd "C:\Projects\job-hunt\servers\concourstunisie"
npm install
npm run build
```

## Health check

```powershell
node dist/index.js --health
```

## Tests

```powershell
npm run unit    # offline, against dist/
npm run smoke   # live, read-only, over stdio
```

## MCP config

Generated from `servers.json` at the workspace root:

```powershell
cd "C:\Projects\job-hunt"
npm run config
```

The entry is a stdio server:

```json
{
  "concourstunisie": {
    "command": "node",
    "args": ["C:\\Projects\\job-hunt\\servers\\concourstunisie\\dist\\index.js"]
  }
}
```

## Notes

- The site's own MCP endpoint (`/wp-json/mcp/mcp-adapter-default-server`)
  returns 401 and is not usable without an account. This server uses the public
  `wp/v2` REST API instead.
- Deadlines are extracted from titles and body text with Arabic month names
  (جانفي, فيفري, أفريل, جوان, جويليّة, أوت). They are heuristic: always confirm
  on the announcement or the official notice.
- Detailed, dated site behaviour: `docs/01-flow.md`.
