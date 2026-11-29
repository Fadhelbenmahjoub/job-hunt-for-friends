import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendApplicationRow } from "job-application-core";
import { parseForm, buildFormData } from "../dist/domain/forms.js";
import {
  parseSearchPage,
  parseJobPage,
  parseDocumentsPage,
  parseApplicationsPage,
} from "../dist/domain/keejob.js";

const formHtml = `
<form method="post" action="/jobseeker/profile/personal-informations/">
  <input type="hidden" name="csrfmiddlewaretoken" value="tok123">
  <input name="first_name" value="Ahmed">
  <input name="last_name" value="Ben Salah">
  <input type="radio" name="gender" value="M" checked>
  <input type="radio" name="gender" value="F">
  <select name="country"><option value="788" selected>Tunisie</option><option value="1">Afghanistan</option></select>
  <input type="checkbox" name="has_driving_license" value="on">
</form>`;
const form = parseForm(formHtml, "https://www.keejob.com/jobseeker/profile/personal-informations/");
assert.equal(form.csrf, "tok123");
assert.equal(form.fields.find((f) => f.name === "first_name")?.value, "Ahmed");
assert.equal(form.fields.find((f) => f.name === "gender" && f.checked)?.value, "M");
const data = buildFormData(form, { last_name: "Test", has_driving_license: true });
assert.equal(data.get("csrfmiddlewaretoken"), "tok123");
assert.equal(data.get("last_name"), "Test");
assert.equal(data.get("gender"), "M");
assert.equal(data.get("has_driving_license"), "on");

const searchHtml = `
<div>11 offres d'emploi trouvées</div>
<article>
  <h2><a href="/offres-emploi/249241/developpeur-full-stack-confirme-hf-nabeul/">Développeur Full Stack confirmé -Nabeul</a></h2>
  <a href="/offres-emploi/entreprises/6816/">NEOPRO</a>
  <p>Développement d'applications web modernes.</p>
  <span>CDI</span>
  <span>Nabeul, Nabeul</span>
  <span>13 novembre 2026</span>
</article>`;
const search = parseSearchPage(searchHtml, "https://www.keejob.com/offres-emploi/");
assert.equal(search.total, 11);
assert.equal(search.jobs[0].id, 249241);
assert.equal(search.jobs[0].company, "NEOPRO");
assert.equal(search.jobs[0].contract, "CDI");

const jobHtml = `
<h1>Développeur Full Stack confirmé -Nabeul</h1>
<a href="/offres-emploi/249241/postuler/">Postuler maintenant</a>
<script type="application/ld+json">
{"@context":"https://schema.org/","@type":"JobPosting","title":"Développeur Full Stack confirmé -Nabeul","description":"<p>Missions Next.js et TypeScript.</p>","datePosted":"2026-11-13","validThrough":"2026-12-13","employmentType":["FULL_TIME"],"jobLocation":{"address":{"addressLocality":"Nabeul","addressRegion":"Nabeul","addressCountry":"Tunisie"}},"hiringOrganization":{"name":"NEOPRO","sameAs":"https://neopro.tn"}}
</script>`;
const job = parseJobPage(jobHtml, "https://www.keejob.com/offres-emploi/249241/developpeur-full-stack-confirme-hf-nabeul/");
assert.equal(job.id, 249241);
assert.equal(job.title, "Développeur Full Stack confirmé -Nabeul");
assert.equal(job.company, "NEOPRO");
assert.equal(job.closed, false);
assert.equal(job.applied, false);
assert.match(job.description_text, /Next.js/);

const appliedJob = parseJobPage(
  jobHtml.replace(
    '<a href="/offres-emploi/249241/postuler/">Postuler maintenant</a>',
    "<p>Vous avez déjà postulé</p>",
  ),
  "https://www.keejob.com/offres-emploi/249241/developpeur-full-stack-confirme-hf-nabeul/",
);
assert.equal(appliedJob.applied, true);
assert.equal(appliedJob.closed, false);

const docsHtml = `
<ul>
<li class="jobseeker-list-item">
  <div><p class="font-medium">Cv</p><p class="text-sm">PDF · 110,1 Ko · Mis à jour le 22/10/2025 · Publique · 0 vue</p></div>
  <div class="jobseeker-actions">
    <button hx-post="/jobseeker/documents/other/1000001/main-cv/">Mon CV</button>
    <a href="/media/jobseeker/1/documents/cv.pdf">Télécharger</a>
    <a href="/jobseeker/documents/other/1000001/">Modifier</a>
  </div>
</li>
</ul>`;
const docs = parseDocumentsPage(docsHtml, "https://www.keejob.com/jobseeker/documents/other/");
assert.equal(docs.length, 1);
assert.equal(docs[0].id, 1000001);
assert.equal(docs[0].title, "Cv");

const appsHtml = `
<ul>
<li class="jobseeker-list-item">
  <div><p class="font-medium">Ingénieur Cybersécurité</p><p>INFOSYS · 14/11/2025 · En attente</p></div>
  <a href="/jobseeker/applications/11528781/">Afficher</a>
</li>
</ul>`;
const apps = parseApplicationsPage(appsHtml, "https://www.keejob.com/jobseeker/my-applications/");
assert.equal(apps.length, 1);
assert.equal(apps[0].id, 11528781);
assert.equal(apps[0].status, "En attente");

// Tracker contract: one normalized row in the auto section, hand-written
// sections untouched, duplicates refused.
const trackerDir = fs.mkdtempSync(path.join(os.tmpdir(), "keejob-tracker-"));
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
    "| KEEJOB-1 | Custom row |",
    "",
  ].join("\n"),
  "utf8",
);
const first = appendApplicationRow({
  trackerPath,
  portal: "Keejob",
  company: "NEOPRO",
  title: "Développeur Full Stack confirmé",
  jobId: 249241,
  status: "submitted",
  receiptPath: path.join(trackerDir, "receipt.json"),
  appliedAt: "2026-11-15T10:00:00.000Z",
});
assert.equal(first.appended, true);
const second = appendApplicationRow({
  trackerPath,
  portal: "Keejob",
  company: "NEOPRO",
  title: "Développeur Full Stack confirmé",
  jobId: 249241,
});
assert.equal(second.appended, false);
const trackerContent = fs.readFileSync(trackerPath, "utf8");
assert.match(trackerContent, /\| KEEJOB-1 \| Custom row \|/);
assert.match(trackerContent, /## Auto-recorded applications \(MCP\)/);
assert.equal(trackerContent.match(/249241/g)?.length, 1);
assert.match(trackerContent, /receipt\.json/);
fs.rmSync(trackerDir, { recursive: true, force: true });

// applyJob refuses a second submission by receipt. Keejob's own receipts have no `portal` field, so the guard
// must not filter on it (2026-11-19: the same Acme job was posted twice 10 s apart and got two receipts).
const { findReceiptsForJob } = await import("job-application-core");
const receiptDir = fs.mkdtempSync(path.join(os.tmpdir(), "keejob-receipts-"));
fs.writeFileSync(
  path.join(receiptDir, "2026-11-19T16-10-48-646Z-job-250098-ACME_CREATIVE.json"),
  JSON.stringify({
    site: "https://www.keejob.com",
    job: { id: 250098, title: "Ingénieur IA", company: "ACME CREATIVE", url: "https://www.keejob.com/offres-emploi/250098/ingenieur-ia/" },
    application: { status: "sent" },
  }),
);
assert.equal(findReceiptsForJob({ dir: receiptDir, jobId: 250098, jobUrl: "https://www.keejob.com/offres-emploi/250098/ingenieur-ia/" }).length, 1);
assert.equal(findReceiptsForJob({ dir: receiptDir, jobId: 111111, jobUrl: "https://www.keejob.com/offres-emploi/111111/autre/" }).length, 0);
assert.equal(findReceiptsForJob({ dir: receiptDir, portal: "keejob", jobId: 250098 }).length, 0, "a portal filter would hide Keejob receipts");
fs.rmSync(receiptDir, { recursive: true, force: true });

console.log("unit tests passed");
