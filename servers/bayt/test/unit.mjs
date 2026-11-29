import assert from "node:assert/strict";
import { parseCvPage, parseSearchPage, parseApplyForm, parseJobPage, isExternalApplyUrl, parseApplicationsPage, planSkillAdds } from "../dist/domain/parse.js";

const cvHtml = `<html><body><main>
<h1>Ahmed Ben Salah</h1>
<p>CV reference number: CV12345678</p>
<p>candidate@example.com +216-20123456</p>
<p>89% Your CV score</p>
<div class="card" id="skills">
  <a href="javascript:;" data-js-form="{&quot;name&quot;:&quot;skills&quot;}">Add</a>
  <span class="tag is-round is-secondary is-outline is-large" id="skill-1">
    PYTHON<a href="javascript:;" class="icon is-times" title="Delete" onclick="profileB8.deleteItem('skills', 1, 'skills')"></a>
  </span>
  <span class="tag is-round is-secondary is-outline is-large" id="skill-2">
    TYPESCRIPT<a href="javascript:;" class="icon is-times" title="Delete"></a>
  </span>
</div>
<div class="row">
  <div class="card b p10" id="lang-item-330829124">
    <h6 class="t-small m0">English</h6>
    <div class="card-content"><p class="t-default t-small m0">Expert</p></div>
  </div>
  <div class="card b p10" id="lang-item-330829125">
    <h6 class="t-small m0">French</h6>
    <div class="card-content"><p class="t-default t-small m0">Expert</p></div>
  </div>
</div>
<p>Adds 8% Verify your number to stay reachable</p>
<p>CV attachment CV - English.pdf</p>
<p>Target job title Software Engineer, Devops Engineer, Developer Target job location UAE</p>
<p>Work experience Total years: 3 years Freelance Software Engineer Education Example Engineering School</p>
<p>Education Example Engineering School Trainings and Certifications TOEIC</p>
</main></body></html>`;
const cv = parseCvPage(cvHtml);
assert.equal(cv.cv_reference, "CV12345678");
assert.equal(cv.email, "candidate@example.com");
assert.equal(cv.completion, 89);
assert.deepEqual(cv.skills, ["PYTHON", "TYPESCRIPT"]);
assert.deepEqual(cv.languages, ["English (Expert)", "French (Expert)"]);
assert.ok(!cv.missing.some((item) => /^Adds\b/i.test(item)), "CV-boost score text is not a missing section");
assert.ok(!cv.missing.includes("Add"), "an icon button labelled Add is not a missing section");
assert.ok(!cv.missing.some((item) => /cv attachment/i.test(item)), "the CV attachment is present, so it cannot be missing");

const searchHtml = `<div>74.6K jobs found</div>
<article><h2><a href="/en/uae/jobs/fresher-5507901/">Fresher</a></h2><p>Cognizant</p><p>Summary: Build software.</p><span>Dubai, UAE</span><span>3 days ago</span></article>`;
const search = parseSearchPage(searchHtml, "https://www.bayt.com/en/jobs/");
assert.equal(search.total, 74600, "5.9K/74.6K counts must become numbers, not 74.6000");
assert.equal(search.jobs[0].id, 5507901);
assert.equal(search.jobs[0].title, "Fresher");

// The keyword only filters through the slug route; `?q=` returns the whole feed.
const slug = (query) =>
  query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
assert.equal(slug("Full Stack Developer"), "full-stack-developer");
assert.equal(slug("Node.js"), "node-js");
assert.equal(slug("Développeur web"), "developpeur-web");
assert.equal(new URL(`/en/tunisia/jobs/${slug("React")}-jobs/`, "https://www.bayt.com").pathname,
  "/en/tunisia/jobs/react-jobs/");

const applyHtml = `<form id="applyToJobFormID" action="https://www.bayt.com/en/job/apply/index/5507901/">
<input type="hidden" name="YII_CSRF_TOKEN" value="tok">
<input name="applyToJobForm[emailField]" value="candidate@example.com">
<select name="applyToJobForm[mobPhoneAreaCode]"><option value="216" selected>+216</option></select>
<input name="applyToJobForm[phoneNum]" value="20123456">
<select name="applyToJobForm[cv_id]"><option value="12345678" selected>My Primary CV</option></select>
</form>`;
const form = parseApplyForm(applyHtml, "https://www.bayt.com/en/job/apply/index/5507901/");
assert.equal(form.email, "candidate@example.com");
assert.equal(form.cv_id, "12345678");

const jobHtml = `<h1>Fresher</h1><a href="/en/job/apply/index/5507901/">Easy Apply</a>
<script type="application/ld+json">{"@type":"JobPosting","title":"Fresher","description":"<p>Build software.</p>","hiringOrganization":{"name":"Cognizant"},"jobLocation":{"address":{"addressLocality":"Dubai","addressCountry":"UAE"}}}</script>`;
const job = parseJobPage(jobHtml, "https://www.bayt.com/en/uae/jobs/fresher-5507901/");
assert.equal(job.id, 5507901);
assert.equal(job.company, "Cognizant");
assert.match(job.description_text, /Build software/);

// Employer-collected postings land on /job/apply/external/<id>/ and have no
// Easy Apply form; they must be reported as external, not as a parser failure.
assert.equal(isExternalApplyUrl("https://www.bayt.com/en/job/apply/external/75156855/"), true);
assert.equal(isExternalApplyUrl("https://www.bayt.com/en/job/apply/index/75156855/"), false);

// Search cards: fields come from their own elements, not from the glued card text.
const cardsHtml = `<html><body><div>3.4K jobs found</div><ul>
<li data-js-job="" data-job-id="5507674"><h2><a data-automation-is_external="1" href="/en/uae/jobs/full-stack-developer-5507674/" title="Full Stack Developer">Full Stack Developer</a></h2>
<div class="job-company-location-wrapper"><div><a href="/en/company/asura-gold-2327948/">ASURA GOLD MINING INVESTMENT L.L.C</a></div></div>
<div class="jb-descr"><span>Summary:</span> A talented Full Stack Developer is sought. Responsibilities include APIs.</div>
<dl><dt class="jb-label-location job-company-location-wrapper"><a><span>Dubai</span></a>, <a><span>UAE</span></a></dt><dt class="jb-label-salary">AED 5,509 - AED 7,345</dt><dt class="jb-label-careerlevel">Mid career</dt></dl>
<div class="jb-date"><span>5 days ago</span></div>
<div class="jb-easy-apply"><a href="/en/job/apply/index/5507674/">Easy Apply</a></div></li>
<li data-js-job="" data-job-id="5505169"><h2><a data-automation-is_external="0" href="/en/uae/jobs/backend-engineer-5505169/" title="Backend Engineer">Backend Engineer</a></h2>
<div class="job-company-location-wrapper"><div><a href="/en/company/michael-page-1528978/">Michael Page</a></div></div>
<div class="jb-descr"><span>Summary:</span> As a Backend Engineer you will build services.</div></li>
</ul></body></html>`;
const cards = parseSearchPage(cardsHtml, "https://www.bayt.com/en/jobs/full-stack-developer-jobs/");
assert.equal(cards.total, 3400);
assert.equal(cards.jobs.length, 2);
assert.equal(cards.jobs[0].company, "ASURA GOLD MINING INVESTMENT L.L.C");
assert.equal(cards.jobs[0].location, "Dubai, UAE");
assert.equal(cards.jobs[0].salary, "AED 5,509 - AED 7,345");
assert.equal(cards.jobs[0].career_level, "Mid career");
// The data-automation-is_external attribute is "1" on this Easy Apply card: it must not decide anything.
assert.equal(cards.jobs[0].easy_apply, true);
assert.equal(cards.jobs[0].external, false);
assert.equal(cards.jobs[0].date, "5 days ago");
assert.match(cards.jobs[0].summary, /^A talented Full Stack Developer is sought\./);
assert.equal(cards.jobs[1].company, "Michael Page");
assert.equal(cards.jobs[1].easy_apply, false);
assert.equal(cards.jobs[1].external, true);

// Applications page: only the cards count. Page chrome ("Jobs in Dubai" links, the nav) must not leak in,
// and the company must not carry the "Attach a cover letter / Unapply" menu text.
const appsHtml = `<html><body>
<nav><a href="/en/tunisia/jobs/search/">Job Search</a> <a href="/en/uae/jobs/jobs-in-dubai/">Jobs in Dubai</a></nav>
<div class="col p0b p10l"><div><h6><a href="/en/uae/jobs/backend-engineer-python-trading-systems-5505169/">Backend Engineer - Python, Trading Systems</a></h6>
<ul class="dropdown"><li><a href="/en/job/apply/attachCoverLetter/?jb_id=5505169"> Attach a cover letter </a></li><li><a data-js-aid="unapply">Unapply</a></li></ul></div>
<div class="t-small"><p class="m0y">Michael Page</p><p class="t-mute m0">Abu Dhabi, UAE</p></div>
<dl><div class="row"><dt>Application status:</dt><dd><span>Viewed</span></dd></div><div class="row"><dt>Date applied:</dt><dd>15 Nov 2026</dd></div></dl></div>
<div class="col p0b p10l"><div><h6><a href="/en/saudi-arabia/jobs/network-administrator-5503125/">Network Administrator</a></h6></div>
<div class="t-small"><p class="m0y">Confidential Company</p></div>
<dl><div class="row"><dt>Application status:</dt><dd>Not viewed</dd></div><div class="row"><dt>Date applied:</dt><dd>14 Nov 2026</dd></div></dl></div>
</body></html>`;
const apps = parseApplicationsPage(appsHtml, "https://www.bayt.com/en/myworkspace-j/job-applications/view-applications/");
assert.equal(apps.length, 2);
assert.deepEqual(apps[0], {
  title: "Backend Engineer - Python, Trading Systems",
  url: "https://www.bayt.com/en/uae/jobs/backend-engineer-python-trading-systems-5505169/",
  company: "Michael Page",
  date: "15 Nov 2026",
  status: "Viewed",
});
assert.equal(apps[1].company, "Confidential Company");
assert.equal(apps[1].status, "Not viewed");

// Skills: a request is covered when all its words sit in one existing tag.
{
  const existing = ["PYTHON PROGRAMMING LANGUAGE", "FLUX REACT JS", "TYPESCRIPT", "DevSecOps"];
  const plan = planSkillAdds(existing, ["Python", "TypeScript", "Next.js", "PostgreSQL", "postgresql", "React", "devsecops", "  "]);
  assert.deepEqual(plan.already, ["Python", "TypeScript", "React", "devsecops"]);
  assert.deepEqual(plan.toAdd, ["Next.js", "PostgreSQL"], "repeats are dropped; 'Next.js' is not covered by 'FLUX REACT JS'");
  assert.deepEqual(planSkillAdds([], ["Docker"]).toAdd, ["Docker"]);
}

console.log("unit tests passed");
