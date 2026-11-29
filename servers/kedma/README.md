# Kedma.TN MCP

A read-only MCP server for [Kedma.TN](https://www.kedma.tn) — Tunisian public-sector
concours (مناظرات), private-sector job offers (عروض الشغل) and recruitment news.

It turns Kedma.TN's public Blogger feeds and search pages into 11 typed, cached,
deadline-aware tools for Claude Desktop, Kilo, Cursor or any MCP client.

## Features

- **Search** job posts by Arabic/French keyword, category, deadline status and date.
- **Full-text search** across post bodies (not just titles).
- **Read full announcements** with text, images, PDF attachments and application links.
- **Deadline intelligence**: reads the site's structured `end-date` attributes and
  Arabic/French title dates, then computes `open` / `closing_soon` / `closed` and days remaining.
- **Browse categories** with exact counts computed from the live corpus.
- **Static pages** (FAQ, guides) and **comments**.
- Cached, rate-limited, retrying HTTP client. No API key required.

## Quick start

```bash
npm install
npm run build
node dist/index.js --health   # sanity check against the live site
```

## MCP client configuration

### Kilo (`kilo.json`)

```jsonc
{
  "mcp": {
    "kedma-tn": {
      "type": "local",
      "command": ["node", "C:\\Projects\\job-hunt\\servers\\kedma\\dist\\index.js"],
      "enabled": true,
      "timeout": 30000
    }
  }
}
```

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "kedma-tn": {
      "command": "node",
      "args": ["C:\\Projects\\job-hunt\\servers\\kedma\\dist\\index.js"]
    }
  }
}
```

### Generic stdio

```bash
node dist/index.js
```

The server speaks MCP over stdio and writes logs to stderr only.

## Tools

| Tool | Purpose |
|---|---|
| `search_jobs` | Keyword + category + status + date search (title mode or `deep` full-text). |
| `list_jobs` | Browse by category, status and order (`newest`, `oldest`, `deadline`). |
| `latest_jobs` | Newest posts, cheap single-feed call. |
| `get_job` | Full announcement by URL or Blogger post ID. |
| `upcoming_deadlines` | Deadlines in a time window, sorted ascending. |
| `list_categories` | Curated categories with exact counts + top raw labels. |
| `search_full_text` | Body-text search with cursor pagination. |
| `get_comments` | Comments for a post. |
| `get_blog_info` | Totals, platform metadata and cache stats. |
| `list_pages` | Static pages (FAQ, guides, useful links). |
| `get_page` | Read a static page by URL or title. |

Full schemas and envelopes: [`docs/04-tools.md`](docs/04-tools.md).

## Example prompts

- "Find open concours for engineers in Tunis with deadlines this month."
- "ما هي المناظرات المفتوحة حاليا في وزارة الصحة؟"
- "List job offers published in the last two weeks and their remaining days."
- "Read the ONTT competition announcement and list the required documents."
- "Which posts close within 7 days?"
- "Search full text for '395' and show the post."

## How it works

Kedma.TN is a Blogger blog (blog ID `5010153579380875274`) with no private API. The server
adapts these public surfaces:

| Surface | Endpoint |
|---|---|
| Post lists | `/feeds/posts/{default\|summary}?alt=json` |
| Label filter | `/feeds/posts/{mode}/-/<label>` |
| Single post | `/feeds/posts/default/<postId>?alt=json` |
| Static pages | `/feeds/pages/default?alt=json` |
| Comments | `/feeds/<postId>/comments/default?alt=json` |
| Full-text search | `/search?q=...` (HTML, cursor paginated) |

Key constraints baked into the client:

- Blogger caps post feeds at **79 entries per request**; the client paginates with `start-index`.
- Feed `q` is **title-only**; body search goes through `/search`.
- Feed search totals are unreliable, so pagination stops on empty pages.
- Deadlines live in `div.job[end-date]` inside post HTML; summaries don't include them.
- Arabic entities and RTL text are decoded/normalized before returning.

See [`docs/01-discoveries.md`](docs/01-discoveries.md) for the full verified API map.

## Development

```bash
npm run build        # compile TypeScript
npm run typecheck    # type-only check
npm run smoke        # live feed smoke test
npm run probe        # re-verify all Kedma.TN API behaviors for drift
npm run test:unit    # parser/domain unit tests (offline)
npm run test:e2e     # full MCP stdio end-to-end test
npm run test:extended # corpus, deadlines, pagination, comments
npm run test:audit   # all 11 tools, edge cases, envelopes, concurrency
npm run test:protocol # raw JSON-RPC compliance, stdout purity, clean exit
npm run verify       # build + typecheck + every suite + live drift probe
npm test             # build + unit + e2e
```

## Project layout

```
src/
  index.ts          MCP bootstrap + health check
  config.ts         site constants, limits, TTLs
  client/           HTTP, Blogger feeds, HTML search
  domain/           deadlines, taxonomy, normalization, enrichment
  tools/            MCP tool registrations
docs/               plan, discoveries, rules, API reference, tools, changelog
test/               unit, smoke, e2e and extended tests
```

## Limits and etiquette

- Read-only: the server never posts, comments or modifies Kedma.TN.
- Public data only; no credentials or cookies.
- Respectful defaults: 4 concurrent requests, 100 ms spacing, retries with backoff,
  and TTL caches (2 min–6 h).
- Deadlines are only as reliable as the post. If a post has no `end-date` and no date in
  the title, the status is `unknown` rather than guessed.

## Documentation

- [Plan](docs/00-plan.md)
- [API discoveries](docs/01-discoveries.md)
- [Engineering rules](docs/02-rules.md)
- [API reference](docs/03-api-reference.md)
- [Tool schemas](docs/04-tools.md)
- [Changelog](docs/05-changelog.md)
- [Maintenance and re-discovery guide](docs/06-maintenance.md)

## License

MIT
