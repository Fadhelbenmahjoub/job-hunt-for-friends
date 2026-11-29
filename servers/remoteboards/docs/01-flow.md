# Remote boards: verified behaviour (2026-11-17)

All four feeds are public JSON, no key, no cookies. Checked live with `node dist/index.js --health` and
`npm run smoke`.

## Himalayas

`GET https://himalayas.app/jobs/api/search?q=<words>&country=Tunisia[&page=N]`

- 20 jobs per page, `totalCount`, `offset`, `limit`. Pages with `?page=`; there is no cursor on search.
- `country=Tunisia` returns jobs open to Tunisia or to the whole world. Each job has `locationRestrictions`
  (empty = worldwide) and `timezoneRestrictions`, `seniority[]`, `employmentType`, `minSalary`/`maxSalary` with
  `currency` and `salaryPeriod`, `pubDate` and `expiryDate` as epoch seconds, `applicationLink` and `guid`
  (the listing URL, used as the id).
- The board caches for 24 hours; polling more often gains nothing. It asks for a visible link back.

## Jobicy

`GET https://jobicy.com/api/v2/remote-jobs?count=50&tag=<one word>`

- `jobs[]` with a numeric `id`, `jobTitle`, `companyName`, `jobGeo` (text: "Anywhere", "Brazil", "Canada, Poland, UK"),
  `jobLevel`, `jobType[]`, `jobIndustry[]`, `salaryMin/Max/Currency/Period`, `pubDate` (ISO), `url`.
- Only the last 7 days. `tag` takes a single keyword; the rest of the query is matched locally.
- `jobGeo` is the board's own restriction, so a named country other than Tunisia means false for eligibility.
- Asks for credit and that application buttons lead to the listing it serves (`apply_url` = `url`).

## Remote OK

`GET https://remoteok.com/api`

- A JSON array of about 100 jobs. Element 0 is a legal notice without a `position`: skip it.
- `id` (string), `position`, `company`, `tags[]`, `location` (free text, may be the head office), `salary_min/max`
  (0 = unknown), `date`, `url`, `apply_url`. No server-side search: filtered locally.
- Eligibility from `location` is only trusted when it says worldwide or names Tunisia/Africa.

## Arbeitnow

`GET https://www.arbeitnow.com/api/job-board-api[?page=N]`

- `data[]`, 300 per page, `links.next`. Fields: `slug`, `title`, `company_name`, `remote` (boolean), `location`,
  `tags`, `job_types`, `created_at` (epoch seconds), `url`. Mostly German on-site jobs, so `remote_only` matters.

## Choices and traps

- Matching is by whole words over title, tags and summary. Substring matching made "node" hit "Enode" and
  "Nordics"; adding the company name made a company called Laravel look like a Laravel job.
- Jobicy ids are numbers. Code that only accepts strings silently drops every Jobicy job (a unit test covers it).
- The same job posted on two boards is merged by normalized title and company; the first board in the list wins.
- Remotive is skipped: its free feed shows a tiny part of the jobs and it forbids showing them on other job sites.
- Limits kept polite: two requests at a time, 300 ms apart, one retry on network errors and 5xx, never on 429.

## Applying from these boards (checked 2026-11-17)

- `external_apply` on a board listing URL fails with UNSUPPORTED ("No forward button was found"): a listing page is not an application form.
- Himalayas job pages answer with a Cloudflare "Just a moment..." check in the controlled Chrome. Only the human passes it.
- Remote OK: Apply is `/l/<id>`, which redirects back to its own listing; the employer link appears only through the page script.
- Jobicy: "Apply Now" is a script button on the listing page.
- So the flow is: pick the lead here, the human clicks Apply and passes any check, then `external_apply` runs on the employer/ATS URL reached.
