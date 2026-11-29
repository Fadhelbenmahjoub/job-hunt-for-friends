// Offline unit tests: mapping, query building, apply payload and the in-page script.
import assert from "node:assert/strict";
import { buildAuthedScript } from "../dist/client/api.js";
import { buildApplyPayload, buildJobsQuery, durationEnum, formatBudget, mapAccount, mapApplications, mapJobCard, mapJobDetail } from "../dist/domain/map.js";
import { jobSlug } from "../dist/tools/index.js";

const job = {
  _id: "6aec4226cef6b06e7248e61b",
  slug: "developpement-web-48e61b",
  title: " Développement Web ",
  description: "<p>Créer un <b>site</b></p>",
  category: "web-development",
  skills: ["React", "Node.js"],
  budget: { budgetType: "fixed", amount: 1500, amountMin: 800, amountMax: 1500, currency: "TND" },
  estimatedDuration: "one_to_three_months",
  experienceLevel: "intermediate",
  status: "open",
  unitsCost: 9,
  proposalRange: "10-20",
  openedAt: "2026-11-05T09:09:46.235Z",
  clientProfileId: { displayName: "Lemino L.", kycVerified: true, rating: 4.5, reviewCount: 3, totalSpent: 110, paymentMethodVerified: true },
};

const card = mapJobCard(job);
assert.equal(card.title, "Développement Web");
assert.equal(card.url, "https://tunisiefreelance.tn/fr/jobs/developpement-web-48e61b");
assert.equal(card.budget, "800-1500 TND");
assert.equal(card.units_cost, 9);
assert.equal(card.client_verified, true);
assert.equal(card.excerpt, "Créer un site");
assert.equal(formatBudget({ budgetType: "hourly", amount: 40, currency: "EUR" }), "40 EUR/h");
assert.equal(formatBudget({ amount: 0 }), null);

const detail = mapJobDetail({ job: { ...job, screeningQuestions: [{ question: "Combien d'années ?" }, "Disponible ?"] }, clientStats: { totalJobs: 3 }, activity: { interviewingCount: 2 } });
assert.deepEqual(detail.screening_questions, ["Combien d'années ?", "Disponible ?"]);
assert.equal(detail.client_details.jobs_posted, 3);
assert.equal(detail.can_apply, true);
assert.equal(mapJobDetail({ job: { ...job, status: "closed" } }).can_apply, false);
assert.match(mapJobDetail({ job: { ...job, isDirectHire: true } }).cannot_apply_reason, /direct hire/);

const query = new URLSearchParams(buildJobsQuery({ search: " react ", category: "web-development", page: 2, limit: 500 }));
assert.equal(query.get("search"), "react");
assert.equal(query.get("category"), "web-development");
assert.equal(query.get("page"), "2");
assert.equal(query.get("limit"), "100");

// the body the site's own apply page sends
const payload = buildApplyPayload({ jobId: "j1", budgetType: "hourly", coverLetter: " Bonjour ", rate: 40, currency: "EUR", deliveryDays: 14.9, screeningAnswers: [" oui "] });
assert.deepEqual(payload, {
  jobId: "j1",
  coverLetter: "Bonjour",
  proposedRate: { type: "hourly", amount: 40, currency: "EUR" },
  estimatedDuration: "less_than_one_month",
  bidAmount: 0,
  attachments: [],
  screeningAnswers: ["oui"],
});
assert.equal(durationEnum(30), "less_than_one_month");
assert.equal(durationEnum(31), "one_to_three_months");
assert.equal(durationEnum(90), "one_to_three_months");
assert.equal(durationEnum(91), "three_to_six_months");
assert.equal(durationEnum(180), "three_to_six_months");
assert.equal(durationEnum(181), "more_than_six_months");
assert.equal(buildApplyPayload({ jobId: "j", budgetType: "fixed", coverLetter: "x", rate: 1, currency: "TND", deliveryDays: 1 }).proposedRate.type, "fixed");
assert.equal("screeningAnswers" in buildApplyPayload({ jobId: "j", budgetType: "fixed", coverLetter: "x", rate: 1, currency: "TND", deliveryDays: 1 }), false);

assert.equal(mapAccount({}).logged_in, false);
assert.equal(mapAccount({ user: { _id: "u1", firstName: "A", lastName: "B", email: "a@b.c" } }).name, "A B");
const apps = mapApplications({ applications: [{ _id: "a1", status: "pending", jobId: { _id: "j1", title: "T", slug: "t" }, proposedRate: { amount: 1000, currency: "TND", type: "fixed" }, createdAt: "2026-11-15" }], pagination: { total: 4 } });
assert.equal(apps.total, 4);
assert.equal(apps.applications[0].job_slug, "t");
assert.equal(apps.applications[0].rate, "1000 TND");
assert.deepEqual(mapApplications(null), { total: 0, applications: [] });
// No status field in the real API: derive it from the flags.
{
  const { proposalStatus } = await import("../dist/domain/map.js");
  assert.equal(proposalStatus({}), "sent, not viewed yet");
  assert.equal(proposalStatus({ viewedByClientAt: "2026-11-01T00:00:00Z" }), "viewed by client");
  assert.equal(proposalStatus({ viewedByClientAt: "x", shortlisted: true }), "shortlisted");
  assert.equal(proposalStatus({ shortlisted: true, offerState: { hasPendingOffer: true } }), "offer pending");
  assert.equal(proposalStatus({ withdrawn: true, shortlisted: true }), "withdrawn");
  assert.equal(proposalStatus({ withdrawalStatus: "active" }), "sent, not viewed yet");
  assert.equal(proposalStatus({ contractBuyerSigned: true, contractSellerSigned: true }), "contract signed");
  const real = mapApplications({ applications: [{ _id: "a", jobId: { _id: "j", title: "T", slug: "t", status: "open" }, unitsSpent: 6, viewedByClientAt: null, proposedRate: { amount: 1300, currency: "TND", type: "fixed" } }] });
  assert.equal(real.applications[0].status, "sent, not viewed yet");
  assert.equal(real.applications[0].units_spent, 6);
  assert.equal(real.applications[0].job_status, "open");
}

assert.equal(jobSlug("https://tunisiefreelance.tn/fr/jobs/developpement-web-48e61b?x=1"), "developpement-web-48e61b");
assert.equal(jobSlug("job-b8a44b"), "job-b8a44b");
assert.throws(() => jobSlug("not a slug!"), (error) => error.code === "INVALID_INPUT");

// the in-page script refreshes the single-use cookie itself and can never return the token
const script = buildAuthedScript("POST", "/api/applications", { jobId: "j1" });
assert.match(script, /\/api\/user\/refresh-token/);
assert.match(script, /X-CSRF-Token/);
assert.match(script, /sessionStorage\.setItem\(KEY, access\)/);
assert.ok(!/return\s*\{[^}]*access/.test(script), "script must not return the access token");
assert.ok(script.includes(JSON.stringify(JSON.stringify({ jobId: "j1" }))));
assert.ok(buildAuthedScript("GET", "/api/user/me").includes('const method = "GET"') === false);
assert.throws(() => buildAuthedScript("GET", "https://evil.test/x"), (error) => error.code === "INVALID_INPUT");

console.log("unit tests passed");
