import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendApplicationRow } from "job-application-core";
import {
  htmlToText,
  parseApplicationsPage,
  parseApplyForm,
  parseJobPage,
  parseResumeSection,
  parseSearchPage,
} from "../dist/domain/parse.js";

const searchHtml = `
<div class="sj-results-count"><span>70</span> offres disponibles</div>
<input type="hidden" name="searchId" value="1794681712.6003" />
<div class="sj-job-card" id="2072808">
  <div class="sj-card-content">
    <div class="sj-card-title"><a href="/job/2072808/test-job/">Développeur Full Stack React / Laravel</a></div>
    <div class="sj-card-company"><a href="/company/1/it-labs/">IT-Labs</a><span class="sj-sep">·</span>Les Berges du Lac 2</div>
    <div class="sj-card-desc">Missions React et Laravel.</div>
    <div class="sj-card-tags"><span class="sj-card-tag sj-loc">Les Berges du Lac 2</span><span class="sj-card-tag sj-type">CDI</span></div>
  </div>
  <div class="sj-card-right"><a class="sj-card-btn" href="/job/2072808/test-job/">Voir Plus</a></div>
</div>
<div class="sj-pagination"><a class="sj-page-btn" href="?page=2">2</a><a class="sj-arrow" href="?page=2">→</a></div>`;

const search = parseSearchPage(searchHtml, "https://www.tanitjobs.com/jobs/");
assert.equal(search.total, 70);
assert.equal(search.searchId, "1794681712.6003");
assert.equal(search.cards.length, 1);
assert.equal(search.cards[0].id, 2072808);
assert.equal(search.cards[0].company, "IT-Labs");
assert.equal(search.cards[0].contract, "CDI");
assert.equal(search.has_next, true);

const jobHtml = `
<h1>Ingénieur développement</h1>
<button class="btn-apply" data-href="https://www.tanitjobs.com/apply-now/?listing_id=2072808&ajaxRelocate=1" data-applied=""></button>
<div class="detail-offre">1602 Vues<br/>468 candidats<br/></div>
<script type="application/ld+json">
{"@context":"http://schema.org","@type":"JobPosting","datePosted":"2026-10-31T21:48:31+01:00","validThrough":"2026-11-30T21:48:31+01:00","description":"<p>Missions React et Laravel</p>","employmentType":["FULL_TIME"],"title":"Développeur Full Stack React / Laravel","url":"https://www.tanitjobs.com/job/2072808/test/","jobLocation":{"@type":"Place","address":{"@type":"PostalAddress","addressLocality":"Les Berges du Lac 2","addressRegion":"Tunis","addressCountry":{"@type":"Country","name":"Tunisie"}}},"hiringOrganization":{"@type":"Organization","name":"IT-Labs","sameAs":"https://it-labs.tn","logo":"https://www.tanitjobs.com/logo.png"},"occupationalCategory":"Informatique"}
</script>`;

const job = parseJobPage(jobHtml, "https://www.tanitjobs.com/job/2072808/test/");
assert.equal(job.id, 2072808);
assert.equal(job.title, "Développeur Full Stack React / Laravel");
assert.equal(job.company, "IT-Labs");
assert.equal(job.location, "Les Berges du Lac 2, Tunis, Tunisie");
assert.equal(job.applied, false);
assert.equal(job.expired, false);
assert.equal(job.views, 1602);
assert.equal(job.applicants, 468);
assert.match(job.description_text, /React et Laravel/);

const formHtml = `
<form id="apply-form" action="https://www.tanitjobs.com/apply-now/" method="post" enctype="multipart/form-data">
  <input type="hidden" name="is_data_submitted" value="1" />
  <input type="hidden" name="listing_id" value="2072808" />
  <input name="name" value="Ben Salah Ahmed" />
  <input name="email" value="candidate@example.com" />
  <input name="phone" value="20123456" />
  <select name="id_resume">
    <option value="0">Sélectionnez votre CV</option>
    <option value="1000002" selected>Ingénieur Logiciel Full-Stack</option>
  </select>
  <textarea name="comments"></textarea>
  <input type="file" name="file_tmp" />
</form>`;

const form = parseApplyForm(formHtml, "https://www.tanitjobs.com/apply-now/?listing_id=2072808");
assert.equal(form.listing_id, 2072808);
assert.equal(form.email, "candidate@example.com");
assert.equal(form.resumes[0].id, 1000002);
assert.equal(form.resumes[0].selected, true);

// The site swaps the form for an alert when the account already applied: the
// tool must report a duplicate, not a rejected application.
function thrown(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected the parser to throw");
}

const alreadyApplied = thrown(() =>
  parseApplyForm(
    `<div class="alert alert-warning">Vous avez déjà postulé à ce poste</div>`,
    "https://www.tanitjobs.com/apply-now/?listing_id=2066378",
  ),
);
assert.equal(alreadyApplied.code, "ALREADY_APPLIED");

const closed = thrown(() =>
  parseApplyForm(`<div class="alert">Cette offre est expirée.</div>`, "https://www.tanitjobs.com/apply-now/"),
);
assert.equal(closed.code, "APPLICATION_REJECTED");

const applicationsHtml = `
<div class="cc-apps-list">
  <div class="cc-app-card" data-status="Nouveau">
    <div class="cc-app-title"><a href="https://www.tanitjobs.com/job/2072808/test/">Ingénieur développement</a></div>
    <div class="cc-app-company">IT-Labs · Tunis, Tunisie</div>
    <div class="cc-app-meta">Postulé le 14/11/2026 · 469 candidats · 1 poste</div>
    <span class="cc-app-status cc-status-pending">En attente</span>
  </div>
</div>`;

const applications = parseApplicationsPage(applicationsHtml);
assert.equal(applications.applications.length, 1);
assert.equal(applications.applications[0].applied_at, "14/11/2026");
assert.equal(applications.applications[0].status, "En attente");

assert.equal(htmlToText("<p>Bonjour&nbsp;<b>Tanit</b></p>"), "Bonjour Tanit");

// Tracker contract: one normalized row in the auto section, hand-written
// sections untouched, duplicates refused.
const trackerDir = fs.mkdtempSync(path.join(os.tmpdir(), "tanitjobs-tracker-"));
const trackerPath = path.join(trackerDir, "tracker.md");
fs.writeFileSync(
  trackerPath,
  [
    "# Tracker",
    "",
    "Last updated: 2026-11-01",
    "",
    "## Hand-written",
    "",
    "| Ref | Role |",
    "|---|---|",
    "| TANIT-1 | Custom row |",
    "",
  ].join("\n"),
  "utf8",
);
const first = appendApplicationRow({
  trackerPath,
  portal: "TanitJobs",
  company: "IT-Labs",
  title: "Ingénieur développement",
  jobId: 2072808,
  status: "submitted",
  receiptPath: path.join(trackerDir, "receipt.json"),
  appliedAt: "2026-11-15T10:00:00.000Z",
});
assert.equal(first.appended, true);
const second = appendApplicationRow({
  trackerPath,
  portal: "TanitJobs",
  company: "IT-Labs",
  title: "Ingénieur développement",
  jobId: 2072808,
});
assert.equal(second.appended, false);
const trackerContent = fs.readFileSync(trackerPath, "utf8");
assert.match(trackerContent, /\| TANIT-1 \| Custom row \|/);
assert.match(trackerContent, /## Auto-recorded applications \(MCP\)/);
assert.equal(trackerContent.match(/2072808/g)?.length, 1);
assert.match(trackerContent, /receipt\.json/);
fs.rmSync(trackerDir, { recursive: true, force: true });

// On-site resume editor: the list lives in experiences.push({...}) calls, strings use addslashes
// style escaping (\') and may contain raw line breaks; hidden form inputs must be replayed.
const resumeHtml = `
<form id="editListingForm" method="post" enctype="multipart/form-data">
  <input type="hidden" name="action" value="save_info" />
  <input type="hidden" name="listing_id" value="" />
  <input type="hidden" name="form_token" value="tok123" />
  <input type="hidden" name="Experience" value="689" />
  <input type="hidden" name="action_add" id="hidden_action_add" value="" />
</form>
<script>
function addDemo() {
  experiences.push({
      title: "Stagiaire Ingénieur Logiciel, Système de Sondage",
      org: "TeamDev",
      start_date: "2024-06",
      end_date: "2024-08",
      desc: "Développement d\\'un système de sondage,
suite de la ligne.",
      is_current: "0"
  });
  experiences.push({ title: "Ingénieur", org: "Acme", start_date: "2025-01", end_date: "", desc: "", is_current: "1" });
  educations.push({ title: "Génie Informatique", org: "EPI", start_date: "2022-09", end_date: "2025-09", is_current: "0" });
}
</script>`;
const resume = parseResumeSection(resumeHtml, "Experience");
assert.equal(resume.entries.length, 2);
assert.equal(resume.entries[0].org, "TeamDev");
assert.equal(resume.entries[0].from, "2024-06");
assert.match(resume.entries[0].description, /^Développement d'un système de sondage,/);
assert.match(resume.entries[0].description, /suite de la ligne\.$/);
assert.equal(resume.entries[1].current, true);
const baseNames = resume.base.map(([name]) => name);
assert.deepEqual(baseNames, ["action", "listing_id", "form_token", "Experience"]);
const education = parseResumeSection(resumeHtml, "Education");
assert.equal(education.entries.length, 1);
assert.equal(education.entries[0].title, "Génie Informatique");
assert.throws(() => parseResumeSection("<p>no form</p>", "Experience"), /editor form was not found/);

// Section forms: every field is read back and posted in order; overrides replace values; files post empty.
{
  const { parseEditForm, serializeEditForm, optionsForLabels, fieldOptions, skillsToHtml, htmlToLines } = await import("../dist/domain/editform.js");
  const formHtml = `<form id="editListingForm">
    <input type="hidden" name="action" value="save_info"/><input type="hidden" name="form_token" value="tok"/>
    <input type="text" name="Title" value="Old title"/>
    <select name="JobCategory[]" multiple><option value="705" selected>Informatique</option><option value="708" selected>Commerce</option><option value="1041">Sécurité</option></select>
    <select name="id_Resume_CurrentStatus"><option value="">Choisir</option><option value="1034" selected>Content</option></select>
    <textarea name="Skills"><p>Python</p></textarea>
    <input type="file" name="Photo"/><input type="hidden" name="action_add" value=""/>
  </form>`;
  const form = parseEditForm(formHtml, "Interests");
  assert.deepEqual(form.fields.map((f) => f.name), ["action", "form_token", "Title", "JobCategory[]", "id_Resume_CurrentStatus", "Skills", "Photo", "action_add"]);
  assert.deepEqual(form.fields.find((f) => f.name === "JobCategory[]").values, ["705", "708"]);
  const ids = optionsForLabels(fieldOptions(form, "JobCategory[]"), ["informatique", "Securite"]);
  assert.deepEqual(ids, ["705", "1041"], "labels match ignoring case and accents");
  assert.throws(() => optionsForLabels(fieldOptions(form, "JobCategory[]"), ["Mecanique"]), /not an option/);
  const parts = serializeEditForm(form, { Title: "New", "JobCategory[]": ids });
  assert.deepEqual(parts.filter((p) => p.name === "JobCategory[]").map((p) => p.value), ["705", "1041"], "multiple select posts one part per value");
  assert.equal(parts.find((p) => p.name === "Title").value, "New");
  assert.equal(parts.find((p) => p.name === "Photo").file, true);
  assert.equal(parts.find((p) => p.name === "id_Resume_CurrentStatus").value, "1034", "untouched fields are re-posted");
  assert.equal(skillsToHtml(["Backend : Node.js & Go", "", " Données : SQL "]), "<p>Backend : Node.js &amp; Go</p><p>Données : SQL</p>");
  assert.deepEqual(htmlToLines("<p>Backend : Node.js &amp; Go</p><p>Données : SQL</p>"), ["Backend : Node.js & Go", "Données : SQL"]);
}

console.log("unit tests passed");
