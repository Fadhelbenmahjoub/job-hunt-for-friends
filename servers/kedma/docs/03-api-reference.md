# Kedma.TN — API Reference

All endpoints are public and require no authentication.

Base: `https://www.kedma.tn`

## Posts

### List posts (full content)

```http
GET /feeds/posts/default?alt=json&max-results=79&start-index=1
```

Optional: `orderby=published|updated`, `published-min`, `published-max`,
`updated-min`, `updated-max`, `q`, `redirect=false`, `alt=json-in-script&callback=cb`.

### List posts (summary)

```http
GET /feeds/posts/summary?alt=json&max-results=79&start-index=1
```

### By label

```http
GET /feeds/posts/summary/-/Concours?alt=json&max-results=79
GET /feeds/posts/default/-/%D9%85%D9%86%D8%A7%D8%B8%D8%B1%D8%A9?alt=json&max-results=79
```

Exact count without entries:

```http
GET /feeds/posts/summary/-/Concours?alt=json&max-results=0
```

### Single post

```http
GET /feeds/posts/default/3775166062292818872?alt=json
```

Returns `{ version, encoding, entry }`.

### Full-text search (HTML)

```http
GET /search?q=concours&max-results=20
GET /search?q=concours&updated-max=2026-04-10T20:37:00%2B01:00&max-results=20&start=10&by-date=false
```

## Pages

```http
GET /feeds/pages/default?alt=json&max-results=50
```

Known page URLs:

| Title | URL |
|---|---|
| FAQ concours | `/p/concours-tunisie.html` |
| Registration guide | `/p/inscriptioneducationtn.html` |
| Useful links | `/p/blog-page.html` |
| Sitemap page | `/p/sitemap.html` |
| About | `/p/a-propos.html` |
| Contact | `/p/contact.html` |
| Privacy | `/p/privacy-policy.html` |
| PDF converter | `/p/pdf-convertir-une-photo-en-pdf.html` |
| Recherche | `/p/recherche.html` |

## Comments

```http
GET /feeds/comments/default?alt=json&max-results=20
GET /feeds/3775166062292818872/comments/default?alt=json&max-results=20
```

## Sitemap

```http
GET /sitemap.xml
GET /sitemap.xml?page=1
GET /sitemap.xml?page=2
```

967 URLs, identical to the feed's post set.

## Alternate feeds and page variants

```http
GET /rss.xml                 # full-site RSS (≈1.17 MB)
GET /atom.xml                # full-site Atom (≈1.20 MB)
GET /2026/11/                # monthly archive HTML
GET /search/label/Concours   # label page HTML
GET /<post-url>?m=1          # mobile HTML (same content)
GET /<post-url>?amp=1        # AMP query (same content, not real AMP)
```

`/feed.xml`, `/manifest.json`, and `/<post-url>/amp` return 404.

Feed offset boundary: `start-index=967` is the last post; `968` returns no entry.

## Post page

```http
GET /2026/11/concours-ontt-2026.html
```

Useful selectors:

| Data | Selector |
|---|---|
| Title | `h1.entry-title` |
| Published | `time.published[datetime]` |
| Body | `#post-body`, `.post-body.entry-content` |
| Labels | `a[rel=tag]` |
| Comment count | `.entry-comments-link a` |
| Deadline | `div.job[end-date]` |
| JSON-LD | `script[type="application/ld+json"]` (`Article`) |

## Response shapes

### Feed envelope

```json
{
  "version": "1.0",
  "encoding": "UTF-8",
  "feed": {
    "id": { "$t": "tag:blogger.com,1999:blog-5010153579380875274" },
    "updated": { "$t": "..." },
    "category": [ { "term": "Concours" } ],
    "openSearch$totalResults": { "$t": "967" },
    "openSearch$startIndex": { "$t": "1" },
    "openSearch$itemsPerPage": { "$t": "79" },
    "entry": [ { "...": "..." } ]
  }
}
```

### Single post

```json
{
  "version": "1.0",
  "encoding": "UTF-8",
  "entry": { "id": { "$t": "..." }, "content": { "$t": "<html>" }, "...": "..." }
}
```

### Comment entry

```json
{
  "id": { "$t": "tag:blogger.com,1999:blog-...post-<commentId>" },
  "published": { "$t": "2026-02-12T19:09:42.581+01:00" },
  "title": { "$t": "..." },
  "content": "plain text",
  "author": [ { "name": { "$t": "Admin" } } ],
  "thr$in-reply-to": { "ref": "...", "href": "...", "source": "..." },
  "link": [ { "rel": "alternate", "href": "..." } ]
}
```

## HTML search article

```html
<article class='blog-post hentry index-post post-0'>
  <span class='entry-category'>خدمة</span>
  <a class='entry-image-link' href='POST_URL'>
    <span class='entry-thumb' data-image='IMAGE_URL'></span>
  </a>
  <h2 class='entry-title'>
    <a class='entry-title-link' href='POST_URL' rel='bookmark'>TITLE</a>
  </h2>
  <div class='entry-meta'>
    <time class='published' datetime='2025-10-01T00:05:00+01:00'>10/01/2025</time>
  </div>
  <p class='entry-excerpt excerpt'>SNIPPET</p>
</article>
```

Pagination:

```html
<a class='blog-pager-older-link load-more'
   data-load='https://www.kedma.tn/search?q=concours&updated-max=...&max-results=20&start=10&by-date=false'>
```

## Deadline markup

```html
<div align="center" class="job" end-date="2026-12-13T23:59:59">
  <span><p class="status"></p></span>
</div>
```

`endjob.js` replaces `.status` with:

- Open: `التسجيل مفتوح` + countdown + `آخر أجل: <formatted date>`
- Closed: `انتهى أجل التسجيل` + `تاريخ انتهاء التسجيل: <formatted date>`

## cURL examples

```bash
curl -s "https://www.kedma.tn/feeds/posts/summary?alt=json&max-results=5" | jq '.feed.entry[] | {title: .title.$t, url: (.link[] | select(.rel=="alternate") | .href)}'

curl -s "https://www.kedma.tn/feeds/posts/default/-/Concours?alt=json&max-results=0" | jq '.feed["openSearch$totalResults"]'

curl -s "https://www.kedma.tn/feeds/posts/default/3775166062292818872?alt=json" | jq -r '.entry.content.$t' | grep -o 'end-date="[^"]*"'
```
