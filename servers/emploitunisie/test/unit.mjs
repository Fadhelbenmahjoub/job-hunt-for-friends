import assert from "node:assert/strict";
import { jobIdFromUrl, parseApplyForm, parseCompanyPage, parseJobPage, parseSearchPage } from "../dist/domain/parse.js";

// --- search page -----------------------------------------------------------
const searchHtml = `<html><body>
<h2>3 Offres d'emploi trouvées</h2>
<div class="card-job" data-href="/offre-emploi-tunisie/software-developer-tunis-494918">
  <h3><a href="/offre-emploi-tunisie/software-developer-tunis-494918" title="Software Developer - Tunis">Software Developer - Tunis</a></h3>
  <a class="company-name" href="/recruteur/494894">Veradlega Ltd</a>
  <div class="card-job-description"><p>Role Overview We are looking for a skilled Software Developer.</p></div>
  <ul>
    <li>Région de : Tunis &amp; International</li>
    <li>Contrat proposé : CDI</li>
    <li>Niveau d'expérience : Expérience entre 2 ans et 5 ans</li>
    <li>Niveau d'études requis : Bac+5 et plus</li>
    <li>Compétences clés : REACT - NODE JS - TYPESCRIPT</li>
  </ul>
  <time datetime="2026-11-13"></time>
</div>
<div class="card-job" data-href="/offre-emploi-tunisie/duplicate-494918">
  <h3><a href="/offre-emploi-tunisie/duplicate-494918">Duplicate</a></h3>
</div>
</body></html>`;
const search = parseSearchPage(searchHtml, "https://www.emploitunisie.com/recherche-jobs-tunisie/react?page=1");
assert.equal(search.total, 3);
assert.equal(search.page, 1);
assert.equal(search.jobs.length, 1, "duplicate ids must be collapsed");
const card = search.jobs[0];
assert.equal(card.id, 494918);
assert.equal(card.title, "Software Developer - Tunis");
assert.equal(card.company, "Veradlega Ltd");
assert.equal(card.company_url, "https://www.emploitunisie.com/recruteur/494894");
assert.equal(card.location, "Tunis & International");
assert.equal(card.contract, "CDI");
assert.equal(card.education, "Bac+5 et plus");
assert.deepEqual(card.skills, ["REACT", "NODE JS", "TYPESCRIPT"]);
assert.equal(card.date, "2026-11-13");
assert.match(card.summary, /skilled Software Developer/);

assert.equal(jobIdFromUrl("https://www.emploitunisie.com/offre-emploi-tunisie/software-developer-tunis-494918"), 494918);
assert.equal(jobIdFromUrl("https://www.emploitunisie.com/recruteur/494894"), null);

// --- job detail: malformed JSON-LD must still parse -------------------------
const jobHtml = `<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Software Developer - Tunis","datePosted":"2026-11-13T10:00:00+01:00","description":"<p>Build enterprise apps.</p>
With more detail.","hiringOrganization":{"@type":"Organization","name":"VERADLEGA LTD"},"jobLocation":{"address":{"addressLocality":"Tunis","addressCountry":"TN"}},"employmentType":["CDI"],}</script>
</head><body>
<div class="card-block-summary"><ul>
  <li class="withicon suitcase"><span>Informatique, nouvelles technologies</span></li>
  <li class="withicon location-dot"><span>Tunis &amp; International</span></li>
  <li class="withicon chart"><span>Expérience entre 2 ans et 5 ans</span></li>
  <li class="withicon graduation-cap"><span>Bac+5 et plus</span></li>
  <li class="withicon file-signature"><span>CDI</span></li>
</ul></div>
<a href="/recruteur/494894">VERADLEGA LTD</a>
<a href="#form-express-application">Postuler</a>
</body></html>`;
const job = parseJobPage(jobHtml, "https://www.emploitunisie.com/offre-emploi-tunisie/software-developer-tunis-494918");
assert.equal(job.id, 494918, "id comes from the URL even with broken JSON-LD");
assert.equal(job.title, "Software Developer - Tunis");
assert.equal(job.company, "VERADLEGA LTD");
assert.equal(job.location, "Tunis, TN");
assert.equal(job.contract_type, "CDI");
assert.equal(job.experience, "Expérience entre 2 ans et 5 ans");
assert.equal(job.education, "Bac+5 et plus");
assert.equal(job.date_posted, "2026-11-13T10:00:00+01:00");
assert.match(job.description_text, /Build enterprise apps/);
assert.equal(job.apply_url, "https://www.emploitunisie.com/offre-emploi-tunisie/software-developer-tunis-494918#form-express-application");
assert.equal(job.closed, false);

const closed = parseJobPage(
  `<html><body><h1>Old job</h1><p>Cette offre n'accepte plus de candidatures.</p></body></html>`,
  "https://www.emploitunisie.com/offre-emploi-tunisie/old-job-111111",
);
assert.equal(closed.closed, true);

// --- express application form ----------------------------------------------
const applyHtml = `<html><body>
<form id="emacandidature-express-application-multistep" enctype="multipart/form-data"
      action="/offre-emploi-tunisie/software-developer-tunis-494918" method="post">
  <input type="hidden" name="job_nid" value="494918">
  <div class="d-none"><input type="text" name="date_naissance_hidden[date]"></div>
  <label for="edit-field-candidat-civilite">Civilité</label>
  <select required name="field_candidat_civilite" id="edit-field-candidat-civilite">
    <option value="">-</option><option value="179">Mr</option><option value="180">Mme</option>
  </select>
  <label for="edit-field-candidat-prenom">Prénom</label>
  <input required type="text" name="field_candidat_prenom" id="edit-field-candidat-prenom">
  <label for="edit-email">Votre email</label>
  <input required type="text" name="email" id="edit-email">
  <input type="file" name="files[field_candidature_resume_und_0]" id="edit-field-candidature-resume-und-0-upload">
  <textarea required name="body"></textarea>
  <input type="checkbox" name="cgu" id="edit-cgu" value="1">
  <input type="submit" id="edit-next" name="op" value="Suivant">
  <input type="submit" name="field_candidature_resume_und_0_upload_button" value="Visualiser">
</form>
<p>Je reconnais avoir lu et accepté les Conditions Générales d'Utilisation</p>
</body></html>`;
const form = parseApplyForm(applyHtml, "https://www.emploitunisie.com/offre-emploi-tunisie/software-developer-tunis-494918");
assert.equal(form.job_id, "494918");
assert.equal(form.method, "POST");
assert.equal(form.action, "https://www.emploitunisie.com/offre-emploi-tunisie/software-developer-tunis-494918");
assert.equal(form.requires_login, false);
assert.equal(form.already_applied, false);
assert.equal(form.closed, false);
const names = form.fields.map((field) => field.name);
assert.ok(names.includes("field_candidat_civilite"));
assert.ok(names.includes("email"));
assert.ok(names.includes("body"));
assert.ok(names.includes("cgu"));
assert.ok(!names.includes("op"), "submit buttons are not form fields");
const civility = form.fields.find((field) => field.name === "field_candidat_civilite");
assert.deepEqual(civility.options, [
  { value: "", label: "-", selected: false },
  { value: "179", label: "Mr", selected: false },
  { value: "180", label: "Mme", selected: false },
]);
assert.equal(civility.label, "Civilité", "label resolved from the for-attribute");

const alreadyHtml = `<html><body><p>Vous avez déjà envoyé une candidature pour cette offre d'emploi</p>
<form id="emacandidature-express-application-multistep"></form></body></html>`;
assert.equal(
  parseApplyForm(alreadyHtml, "https://www.emploitunisie.com/offre-emploi-tunisie/x-1").already_applied,
  true,
);

// --- recruiter page --------------------------------------------------------
const companyHtml = `<html><body>
<h1>VERADLEGA LTD</h1>
<p>Secteur d'activité : Informatique, SSII</p>
<div class="card-block-content">We build enterprise software.</div>
<a href="https://veradlega.example">Site Internet</a>
<div class="card-job"><h3><a href="/offre-emploi-tunisie/software-developer-tunis-494918">Software Developer - Tunis</a></h3></div>
</body></html>`;
const company = parseCompanyPage(companyHtml, "https://www.emploitunisie.com/recruteur/494894");
assert.equal(company.id, 494894);
assert.equal(company.name, "VERADLEGA LTD");
assert.equal(company.sector, "Informatique, SSII");
assert.match(company.description, /enterprise software/);
assert.equal(company.jobs.length, 1);

console.log("unit tests passed");
