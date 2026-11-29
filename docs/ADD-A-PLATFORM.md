# Add a job platform

A short path through `docs\PLAYBOOK.md`, which has the full rules. Each job site is one MCP
server in `servers\<site>`, registered in `servers.json`. Prompt to give the agent:

> Add a server for `https://<site>` following `docs/ADD-A-PLATFORM.md` and `docs/PLAYBOOK.md`.
> Start read-only (`search_jobs`, `get_job`). Ask me before anything that applies or changes
> my account.

## 0. Ask the human first

1. The site's address, and which country it serves.
2. Do they have an account there? Do they want **search only**, or **applying** too?
3. Are they willing to sign in in the controlled browser when needed? They always type their
   own password.

## 1. Check it is not already covered

- Look in `servers.json`: the site may already exist under another key.
- `remoteboards` already searches Himalayas, Jobicy, Remote OK and Arbeitnow.
- Some boards copy others: TunisieJob mirrors TanitJobs and Keejob, for example. Check whether
  the new site has its own jobs.

## 2. Learn the site before writing code (PLAYBOOK section 3)

Find out, in this order, and write each finding in `servers\<site>\docs\01-flow.md` as you go:

1. **Login:** none, a cookie session, a token in the page, or a bot check (Cloudflare) that
   needs a real browser.
2. **Where the data comes from, most stable first:**
   - a JSON API (watch the network tab);
   - a WordPress REST API (`/wp-json/wp/v2/posts`);
   - JSON-LD `JobPosting` in the job page;
   - plain HTML.
3. **Every write (apply, save):** copy the site's own request. Note the required fields, the
   hidden tokens and the success message.
4. **Limits:** page sizes, rate limits, quotas such as "10 applications per month".

## 3. Copy the closest server (PLAYBOOK section 5)

| The site is... | Copy |
|---|---|
| public, WordPress | `servers\tunisietravail` or `servers\emploi-tunisie-travail` |
| public, plain HTML | `servers\tunisie-concours` |
| cookie login, plain HTTP | `servers\freelancermap` (or `servers\keejob`) |
| token inside the page | `servers\careeros` |
| behind a bot check, so it needs the browser | `servers\bayt` |

Rename the folder and the `name` in `package.json` (`<site>-mcp`). Delete the old site's code
but keep the layout: `src\client`, `src\domain` (pure parsing, testable offline), `src\tools`,
`test\unit.mjs`, `test\smoke.mjs`, `README.md`, `docs\01-flow.md`. Paths, receipts, tracker
rows, sessions and errors come from `packages\core`. Never hardcode a `C:\` path.

## 4. Tools (PLAYBOOK section 6)

- Use the standard names so every site works the same: `get_site_info`, `search_jobs`,
  `get_job`, `get_apply_form`, `apply_job`, `list_applications`.
- Anything that sends or changes something: **dry run by default**. It checks for duplicates
  and receipts, never guesses an answer, proves success by reading the site again, and writes
  a receipt and a tracker row only after that.
- Writes are never retried automatically. A retried POST can apply twice.

## 5. Tests

- `test\unit.mjs`: offline tests of the parsing, on a saved page or JSON sample. **Use fake
  data in samples**: never a real name, email, phone or ID number.
- `test\smoke.mjs`: live and **read-only**. It never applies.

## 6. Register and check (PLAYBOOK section 10)

```powershell
# 1. add the entry to servers.json (key, dir, site, auth, portal, requiredCookies, writes, timeout, purpose)
npm install
npm run check -- <key>
npm run check:live -- <key>
npm run config
npm run doctor
```

Then restart the AI tool so it loads the new server. For a cookie site, sign in in the
controlled browser and run `npm run session -- <key>`.

## 7. Write it down

- Add the server to the table in `AGENTS.md` (section 3) and to the table in
  `GETTING-STARTED.md` (step 5).
- Add a dated entry to `docs\LEARNINGS.md`: what surprised you about the site.
- List anything built but not yet tested for real in `docs\ROADMAP.md`.

**Before the first real application on the new site:** do a dry run, show the human, send
one, and check it appears in the site's own list of applications.
