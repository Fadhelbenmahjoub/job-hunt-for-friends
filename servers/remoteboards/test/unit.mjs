import assert from "node:assert/strict";
import {
  dedupe,
  eligibilityFromCountries,
  eligibilityFromText,
  formatSalary,
  mapArbeitnow,
  mapHimalayas,
  mapJobicy,
  mapRemoteOk,
  matchesQuery,
  sortNewestFirst,
  toCard,
} from "../dist/domain/normalize.js";

// ---- Himalayas: an empty country list is worldwide; a list is checked for Tunisia ----
const worldwide = mapHimalayas({
  title: "Full stack (Angular + Node.js)",
  companyName: "Hivex",
  employmentType: "Full Time",
  seniority: ["Mid-level"],
  locationRestrictions: [],
  categories: ["Full-Stack-Developer", "Web-Developer"],
  description: "<p><strong>Hivex</strong> is seeking a <em>Full Stack</em> developer.</p>",
  pubDate: 1793535626,
  applicationLink: "https://himalayas.app/companies/hivex/jobs/full-stack-angular-node-js-852729079?utm_source=api",
  guid: "https://himalayas.app/companies/hivex/jobs/full-stack-angular-node-js-852729079",
});
assert.equal(worldwide.id, "himalayas:https://himalayas.app/companies/hivex/jobs/full-stack-angular-node-js-852729079");
assert.equal(worldwide.eligible_for_tunisia, true);
assert.equal(worldwide.location, "Worldwide");
assert.equal(worldwide.company, "Hivex");
assert.equal(worldwide.posted, new Date(1793535626 * 1000).toISOString());
assert.match(worldwide.description, /Hivex is seeking a Full Stack developer/);
assert.equal(worldwide.salary, null);

assert.equal(eligibilityFromCountries(["Germany", "France"]), false);
assert.equal(eligibilityFromCountries(["Germany", "Tunisia"]), true);
assert.equal(
  mapHimalayas({ title: "X", guid: "https://himalayas.app/companies/a/jobs/b", locationRestrictions: ["Germany"] }).eligible_for_tunisia,
  false,
);
assert.equal(mapHimalayas({ companyName: "no title" }), null);

// ---- Jobicy: geography is free text ----
const jobicy = mapJobicy({
  id: 162678,
  url: "https://jobicy.com/jobs/162678-product-engineer-ai-driven",
  jobTitle: "Product Engineer (AI Driven)",
  companyName: "AE Studio",
  jobIndustry: ["Software Engineering"],
  jobType: ["Full-Time"],
  jobGeo: "Brazil",
  jobLevel: "Senior",
  jobExcerpt: "AE Studio is a development studio.",
  jobDescription: "<p>Long text</p>",
  pubDate: "2026-11-16T15:45:35+00:00",
  salaryMin: 115000,
  salaryMax: 185000,
  salaryCurrency: "USD",
  salaryPeriod: "yearly",
});
assert.equal(jobicy.id, "jobicy:162678");
assert.equal(jobicy.salary, "USD 115,000-185,000 per year");
assert.equal(jobicy.eligible_for_tunisia, false, "Jobicy's geo is the board's own who-may-apply field");
assert.equal(eligibilityFromText("Warsaw"), null, "a free-text location may only be the head office");
assert.equal(eligibilityFromText("Warsaw", true), false);
assert.equal(eligibilityFromText("Anywhere", true), true);
assert.equal(eligibilityFromText("Europe", true), false, "Europe does not include Tunisia");
assert.equal(eligibilityFromText("Anywhere"), true);
assert.equal(eligibilityFromText("Worldwide"), true);
assert.equal(eligibilityFromText("Tunisia, Egypt"), true);
assert.equal(eligibilityFromText("EMEA"), null);
assert.equal(eligibilityFromText(""), null);

// ---- Remote OK: the first feed element is a legal notice ----
assert.equal(mapRemoteOk({ legal: "terms of use" }), null);
const ok = mapRemoteOk({
  slug: "remote-x-1",
  id: "1137796",
  date: "2026-11-13T08:00:21+00:00",
  company: "Fuku",
  position: "Backend Engineer",
  tags: ["python", "backend"],
  description: "<p>About the role</p>",
  location: "Worldwide",
  apply_url: "https://remoteOK.com/remote-jobs/remote-x-1",
  salary_min: 0,
  salary_max: 0,
  url: "https://remoteOK.com/remote-jobs/remote-x-1",
});
assert.equal(ok.id, "remoteok:1137796");
assert.equal(ok.salary, null, "0 means unknown, not a salary");
assert.equal(ok.eligible_for_tunisia, true);
assert.deepEqual(ok.tags, ["python", "backend"]);

// ---- Arbeitnow: German board, remote is a boolean, eligibility unknown ----
const arbeit = mapArbeitnow({
  slug: "junior-dev-berlin-1",
  company_name: "Acme GmbH",
  title: "Junior Developer",
  description: "<p>Wir bieten</p>",
  remote: true,
  url: "https://www.arbeitnow.com/jobs/companies/acme/junior-dev-berlin-1",
  tags: ["Developer"],
  job_types: ["Vollzeit"],
  location: "Berlin",
  created_at: 1794870040,
});
assert.equal(arbeit.remote, true);
assert.equal(arbeit.eligible_for_tunisia, null);
assert.equal(arbeit.employment_type, "Vollzeit");
assert.equal(arbeit.posted, new Date(1794870040 * 1000).toISOString());

// ---- salary formatting ----
assert.equal(formatSalary(0, 0, "USD", "year"), null);
assert.equal(formatSalary(5000, 5000, "EUR", "monthly"), "EUR 5,000 per month");
assert.equal(formatSalary(null, 90000, "USD", "annual"), "USD 90,000 per year");

// ---- search helpers ----
const card = toCard(worldwide);
assert.equal("description" in card, false, "cards carry no full description");
assert.equal(matchesQuery(card, "full stack"), true);
assert.equal(matchesQuery(card, "full cobol"), false, "every word must match");
assert.equal(matchesQuery(card, ""), true);
// whole words only, and the company name does not count
const nodeJob = { ...card, title: "Backend Developer (Node.js)", tags: [], summary: "Build APIs.", company: "Laravel" };
assert.equal(matchesQuery(nodeJob, "node"), true, "'node' matches 'Node.js'");
assert.equal(matchesQuery({ ...nodeJob, title: "Account Executive", summary: "Enode sells to Nordics." }, "node"), false, "no substring hits");
assert.equal(matchesQuery(nodeJob, "laravel"), false, "a company called Laravel is not a Laravel job");

const a = { ...card, id: "himalayas:1", posted: "2026-11-01T00:00:00.000Z" };
const b = { ...card, id: "remoteok:2", title: "Full Stack (Angular + Node.js)", posted: "2026-11-10T00:00:00.000Z" };
const c = { ...card, id: "jobicy:3", title: "Different job", posted: "2026-11-05T00:00:00.000Z" };
assert.equal(dedupe([a, b, c]).length, 2, "same title and company on two boards is one job");
assert.deepEqual(sortNewestFirst([a, c, { ...a, id: "z", title: "Z", posted: "2026-11-20T00:00:00.000Z" }]).map((job) => job.id), ["z", "jobicy:3", "himalayas:1"]);

console.log("unit tests passed");
