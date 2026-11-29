// Offline unit tests: mapping, query building and the in-page script.
import assert from "node:assert/strict";
import { buildFetchScript } from "../dist/client/api.js";
import { buildSearchQuery, mapAccount, mapJobCard, mapJobDetail, mapProfile, mapTracker } from "../dist/domain/map.js";

const job = {
  id: "ca572d9d-51c2-404a-b5b2-25396e7396d5",
  title: " Backend Engineer ",
  description: "<h3>About</h3><p>Build <b>APIs</b></p>",
  company_name: "ACME",
  location: "Berlin, Germany",
  remote: "Hybrid",
  job_type: "Full-time",
  linkedin_url: "https://jobs.acme.test/apply/1",
  application_email: null,
  saved: true,
  applied: false,
  posted_on: "2026-11-05T13:19:23Z",
  min_salary: 50000,
  max_salary: 60000,
  salary_currency: "EUR",
  salary_period: "year",
  required_languages: ["English"],
  tags: [{ name: "Python" }, "Go"],
};

const card = mapJobCard(job);
assert.equal(card.title, "Backend Engineer");
assert.equal(card.work_mode, "Hybrid");
assert.equal(card.apply_url, "https://jobs.acme.test/apply/1");
assert.equal(card.saved, true);
assert.equal(card.excerpt, "About\nBuild APIs".replace("\n", card.excerpt.includes("\n") ? "\n" : " "));

const detail = mapJobDetail(job);
assert.equal(detail.salary, "50000 - 60000 EUR year");
assert.deepEqual(detail.tags, ["Python", "Go"]);
assert.match(detail.how_to_apply, /external_apply/);
assert.equal("excerpt" in detail, false);
assert.match(mapJobDetail({ ...job, application_email: "jobs@acme.test" }).how_to_apply, /email/);
assert.match(mapJobDetail({ ...job, linkedin_url: "" }).how_to_apply, /No application link/);
assert.equal(mapJobDetail({ id: "x", title: "T" }).salary, null);

// search query: exact filter names the API accepts
const query = new URLSearchParams(buildSearchQuery({ query: " react ", work_mode: "Remote", job_type: "Internship", location: "Germany", saved_only: true, page: 3 }));
assert.equal(query.get("query"), "react");
assert.equal(query.get("work_modes"), "Remote");
assert.equal(query.get("job_types"), "Internship");
assert.equal(query.get("locations"), "Germany");
assert.equal(query.get("favorites"), "true");
assert.equal(query.get("page"), "3");
assert.equal(new URLSearchParams(buildSearchQuery({ page: 0 })).get("page"), "1");

// tracker and account
const tracker = mapTracker([
  { id: "a", status: "saved", type: "company", company: { name: "ACME", industry: "Tech" }, job: { id: null, title: null }, count_of_contacts: 2 },
]);
assert.equal(tracker[0].company, "ACME");
assert.equal(tracker[0].job_id, null);
assert.equal(tracker[0].contacts, 2);
assert.deepEqual(mapTracker(null), []);
assert.equal(mapAccount({}).logged_in, false);
assert.equal(mapAccount({ id: "u", first_name: "A", last_name: "B" }).name, "A B");
assert.equal(mapProfile({ profile_completeness: 100, show_to_employers: true }).completeness_percent, 100);

// the in-page script uses the token but can never hand it back
const script = buildFetchScript("PUT", "/api/v1/jobs/x/apply", { apply: true });
assert.match(script, /localStorage\.getItem\("token"\)/);
assert.match(script, /"PUT"/);
assert.ok(script.includes(JSON.stringify(JSON.stringify({ apply: true }))));
assert.ok(!/return\s*\{[^}]*token/.test(script), "script must not return the token");
assert.throws(() => buildFetchScript("GET", "https://evil.test/x"), (error) => error.code === "INVALID_INPUT");

console.log("unit tests passed");
