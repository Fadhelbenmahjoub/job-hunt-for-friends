import assert from "node:assert/strict";
import { parseSearchPage, parseJobPage, parsePayPage, parsePreferencesText } from "../dist/domain/parse.js";

const searchHtml = `<h1>200 Software Engineer Jobs</h1>
<div class="job_seen_beacon">
  <h3 class="jobTitle"><a data-jk="abc123" href="/viewjob?jk=abc123"><span title="Software Engineer">Software Engineer</span></a></h3>
  <span data-testid="company-name">Acme</span>
  <div data-testid="text-location">Tunis, Tunisia</div>
  <div class="job-snippet">Build APIs.</div>
  <span>Easily apply</span>
</div>`;
const search = parseSearchPage(searchHtml, "https://www.indeed.com/jobs");
assert.equal(search.total, 200);
assert.equal(search.jobs[0].key, "abc123");
assert.equal(search.jobs[0].company, "Acme");
assert.equal(search.jobs[0].easy_apply, true);

const jobHtml = `<h1>Software Engineer</h1>
<script type="application/ld+json">{"@type":"JobPosting","title":"Software Engineer","description":"<p>Build APIs.</p>","hiringOrganization":{"name":"Acme"},"jobLocation":{"address":{"addressLocality":"Tunis","addressCountry":"Tunisia"}},"datePosted":"2026-11-14"}</script>
<span>Easily apply</span>`;
const job = parseJobPage(jobHtml, "https://www.indeed.com/viewjob?jk=abc123");
assert.equal(job.key, "abc123");
assert.equal(job.company, "Acme");
assert.match(job.description_text, /Build APIs/);

const payHtml = `<div>25% complete</div><h1>What's the lowest pay you want Indeed to show you?</h1><input type="text" value="1,400"><button>Per month</button>`;
const pay = parsePayPage(payHtml);
assert.equal(pay.minimum_pay, "1,400");
assert.equal(pay.pay_period, "Per month");

// After onboarding the answers live in the profile's Preferences tab, one line per
// value; /onboarding/pay reopens the wizard and reads empty (2026-11-25).
const preferences = parsePreferencesText(
  [
    "Preferences",
    "Employers can't see these preferences.",
    "Job titles",
    "Backend Engineer",
    "Software Engineer",
    "Minimum base pay",
    "$1,500 per month",
    "Commute",
    "Remote",
    "Remote",
    "Job types",
    "Contract",
    "Full-time",
    "Work schedule",
    "Work areas",
    "Tech support or information technology services",
    "Employers can see these preferences.",
    "Availability",
    "I'm available to start immediately",
  ].join("\n"),
);
assert.deepEqual(preferences.job_titles, ["Backend Engineer", "Software Engineer"]);
assert.equal(preferences.minimum_pay, "1500");
assert.equal(preferences.pay_period, "month");
assert.equal(preferences.commute, "Remote");
assert.deepEqual(preferences.job_types, ["Contract", "Full-time"]);
assert.deepEqual(preferences.work_areas, ["Tech support or information technology services"]);
assert.equal(preferences.availability, "I'm available to start immediately");
assert.deepEqual(parsePreferencesText("nothing here"), {
  job_titles: [],
  minimum_pay: null,
  pay_period: null,
  minimum_pay_display: null,
  commute: null,
  job_types: [],
  work_areas: [],
  availability: null,
});

// A decoy link (counting-sequence data-jk) for a job already listed must not become a second result.
const decoyHtml = `<div class="job_seen_beacon"><h3><a data-jk="d67b5b32e86ff2b1"><span title="Full Stack Software Engineer" id="jobTitle-d67b5b32e86ff2b1">Full Stack Software Engineer</span></a></h3><span data-testid="company-name">Climate Finance</span></div>
<div class="job_seen_beacon"><h3><a data-jk="0f1e2d3c4b5a6978"><span title="Full Stack Software Engineer" id="jobTitle-d67b5b32e86ff2b1">Full Stack Software Engineer</span></a></h3><span data-testid="company-name">Climate Finance</span></div>`;
const decoy = parseSearchPage(decoyHtml, "https://www.indeed.com/jobs");
assert.equal(decoy.jobs.length, 1);
assert.equal(decoy.jobs[0].key, "d67b5b32e86ff2b1");

// My Jobs card, shaped like the real page: lines are sibling elements without line breaks between them.
{
  const { parseMyJobsPage } = await import("../dist/domain/parse.js");
  const html = `<ul class="atw-Updates-list"><li><div class="atw-AppCard"><div class="atw-AppCard-mainContainer"><div class="atw-AppCard-jobInfo"><div class="atw-JobInfo-container"><header class="atw-JobInfo"><div>Applied</div><div role="heading"><a href="https://www.indeed.com/viewjob?jk=b134ed9d8b136b66&hl=en" class="atw-JobInfo-jobTitle">Semiotic Labs - Senior Backend Engineer<span>job description opens in a new window</span></a></div><div><span>deCircle</span></div><div><span>San Francisco, CA</span></div><div>Applied on Indeed on Sunday</div></header></div></div><button>Update status</button></div></div></li></ul>`;
  const [entry] = parseMyJobsPage(html, "https://myjobs.indeed.com/applied");
  assert.equal(entry.key, "b134ed9d8b136b66");
  assert.equal(entry.title, "Semiotic Labs - Senior Backend Engineer");
  assert.equal(entry.company, "deCircle");
  assert.equal(entry.location, "San Francisco, CA");
  assert.equal(entry.status, "Applied");
  assert.equal(entry.status_date, "Applied on Indeed on Sunday");
}

console.log("unit tests passed");
