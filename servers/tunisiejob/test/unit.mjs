import assert from "node:assert/strict";
import {
  isInternalJobUrl,
  parseApplicationsPage,
  parseApplyPage,
  parseJobId,
  parseJobPage,
  parseProfilePage,
  parseSearchPage,
} from "../dist/domain/parse.js";

// --- job ids -------------------------------------------------------------
assert.equal(
  parseJobId("https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/"),
  "6af2eb9f3501dc3380706677",
);
assert.equal(
  parseJobId("https://tunisiejob.tn/jobs/external/tanitjobs/2073741/dev-full-stack/"),
  "tanitjobs:2073741",
);
assert.equal(isInternalJobUrl("https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/"), true);
assert.equal(
  isInternalJobUrl("https://tunisiejob.tn/jobs/external/tanitjobs/2073741/dev-full-stack/"),
  false,
);

// --- search page ---------------------------------------------------------
const searchHtml = `
<main>
  <p class="text-xs text-gray-500 mt-1">5 offres avec les critères actuels</p>
  <div id="jobsContainer" class="tj tj-liste">
    <a href="/jobs/6af2eb9f3501dc3380706677/" class="job-card tj-carte tj-carte-interne"
       data-source="plateforme rh" data-title="Technicien Supérieur en Maintenance Industrielle"
       data-company="HR Learning" data-location="soliman, nabeul (8063)" data-contract="cdi"
       data-industry="agroalimentaire" data-date="2026-11-10" data-internal="1"
       data-description="Assurer la maintenance préventive et corrective des équipements industriels.">
      <h3>Technicien Supérieur en Maintenance Industrielle</h3>
      <span>1 400 – 1 600 TND</span>
    </a>
    <a href="/jobs/external/tanitjobs/2073741/developpeur-full-stack/" class="job-card tj-carte"
       data-source="tanitjobs.com" data-title="Développeur Full Stack (Angular / React)"
       data-company="Northstack-unit" data-location="ariana, ariana, tunisie" data-contract="cdi"
       data-industry="informatique" data-date="2026-11-13">
      <h3>Développeur Full Stack (Angular / React)</h3>
      <span>Non communiqué</span>
    </a>
  </div>
</main>`;

const search = parseSearchPage(searchHtml, "https://tunisiejob.tn/jobs/");
assert.equal(search.total, 5);
assert.equal(search.cards.length, 2);
assert.equal(search.cards[0].id, "6af2eb9f3501dc3380706677");
assert.equal(search.cards[0].internal, true);
assert.equal(search.cards[0].company, "HR Learning");
assert.equal(search.cards[0].salary, "1 400 – 1 600 TND");
assert.equal(search.cards[1].internal, false);
assert.equal(search.cards[1].source, "tanitjobs.com");
assert.equal(search.cards[1].title, "Développeur Full Stack (Angular / React)");

// --- internal job page ---------------------------------------------------
const internalJobHtml = `
<html><body>
<main>
  <h1 class="tj-oi-h1">Technicien Supérieur en Maintenance Industrielle</h1>
  <dl class="tj-oi-faits">
    <div><dt>Contrat</dt><dd>CDI</dd></div>
    <div><dt>Mode de travail</dt><dd>Présentiel</dd></div>
    <div><dt>Salaire</dt><dd>1 400 – 1 600 TND</dd></div>
    <div><dt>Expérience</dt><dd>2 ans minimum</dd></div>
    <div><dt>Niveau d'études</dt><dd>Licence / Bac+3</dd></div>
    <div><dt>Secteur</dt><dd>Agroalimentaire</dd></div>
  </dl>
  <a class="tj-oi-action" href="/jobs/6af2eb9f3501dc3380706677/apply/">Postuler</a>
</main>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"JobPosting",
 "title":"Technicien Supérieur en Maintenance Industrielle",
 "description":"<p>Maintenance préventive et corrective.</p>",
 "datePosted":"2026-11-10T10:02:07+00:00",
 "validThrough":"2027-01-09T10:02:07+00:00",
 "employmentType":"FULL_TIME",
 "hiringOrganization":{"@type":"Organization","name":"HR Learning"},
 "jobLocation":{"@type":"Place","address":{"@type":"PostalAddress","addressLocality":"Soliman","addressRegion":"Nabeul","addressCountry":"TN"}},
 "identifier":{"@type":"PropertyValue","value":"6af2eb9f3501dc3380706677"},
 "directApply":true}
</script>
</body></html>`;

const internalJob = parseJobPage(
  internalJobHtml,
  "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/",
);
assert.equal(internalJob.id, "6af2eb9f3501dc3380706677");
assert.equal(internalJob.internal, true);
assert.equal(internalJob.title, "Technicien Supérieur en Maintenance Industrielle");
assert.equal(internalJob.company, "HR Learning");
assert.equal(internalJob.contract, "CDI");
assert.equal(internalJob.work_mode, "Présentiel");
assert.equal(internalJob.salary, "1 400 – 1 600 TND");
assert.equal(internalJob.education, "Licence / Bac+3");
assert.equal(internalJob.sector, "Agroalimentaire");
assert.equal(internalJob.expired, false);
assert.equal(internalJob.applied, false);
assert.equal(
  internalJob.apply_url,
  "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/apply/",
);
assert.match(internalJob.description_text, /Maintenance préventive/);

const appliedJob = parseJobPage(
  internalJobHtml.replace("</main>", "<p>Vous avez déjà postulé à cette offre.</p></main>"),
  "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/",
);
assert.equal(appliedJob.applied, true);

const expiredJob = parseJobPage(
  internalJobHtml.replace("2027-01-09T10:02:07+00:00", "2020-01-09T10:02:07+00:00"),
  "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/",
);
assert.equal(expiredJob.expired, true);

// --- aggregated job page -------------------------------------------------
const externalJobHtml = `
<html><body>
<main>
  <h1 class="tj-oi-h1">Développeur Full Stack (Angular / React – Firebase / Spring Boot)</h1>
  <dl class="tj-oi-faits"><div><dt>Contrat</dt><dd>CDI, CDD, SIVP</dd></div></dl>
  <p>Offre publiée sur <strong>TanitJobs.com</strong> – vous postulerez sur leur site.</p>
  <a class="tjo-postuler" href="https://www.tanitjobs.com/job/2073741/dev-full-stack/" target="_blank">Postuler sur TanitJobs</a>
</main>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"JobPosting","title":"Développeur Full Stack (Angular / React – Firebase / Spring Boot)",
 "description":"<p>Applications web modernes.</p>","datePosted":"2026-11-13","validThrough":"2026-12-13",
 "hiringOrganization":{"name":"Northstack-unit"},"directApply":false,
 "identifier":{"@type":"PropertyValue","value":"tanitjobs:2073741"}}
</script>
</body></html>`;

const externalJob = parseJobPage(
  externalJobHtml,
  "https://tunisiejob.tn/jobs/external/tanitjobs/2073741/developpeur-full-stack/",
);
assert.equal(externalJob.internal, false);
assert.equal(externalJob.id, "tanitjobs:2073741");
assert.equal(externalJob.company, "Northstack-unit");
assert.equal(externalJob.apply_url, null);
assert.equal(externalJob.external_url, "https://www.tanitjobs.com/job/2073741/dev-full-stack/");
assert.equal(externalJob.source_label, "TanitJobs.com");

// --- apply form ----------------------------------------------------------
const applyHtml = `
<html><body>
<main>
  <h2>Technicien Supérieur en Maintenance Industrielle - HR Learning</h2>
  <dl>
    <dt>Nom complet</dt><dd>Ahmed Ben Salah</dd>
    <dt>Email</dt><dd>candidate@example.com</dd>
    <dt>Téléphone</dt><dd>20123456</dd>
    <dt>Expérience</dt><dd>3 ans</dd>
  </dl>
  <form method="post" action="/jobs/6af2eb9f3501dc3380706677/apply/">
    <input type="hidden" name="csrfmiddlewaretoken" value="tok123">
    <textarea name="cover_letter">Bonjour,</textarea>
    <button type="submit">Envoyer ma candidature</button>
  </form>
</main>
</body></html>`;

const form = parseApplyPage(
  applyHtml,
  "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/apply/",
);
assert.equal(form.job_id, "6af2eb9f3501dc3380706677");
assert.equal(form.token, "tok123");
assert.equal(form.has_cover_letter_field, true);
assert.equal(form.applicant.name, "Ahmed Ben Salah");
assert.equal(form.applicant.email, "candidate@example.com");
assert.equal(form.applicant.phone, "20123456");
assert.equal(form.applicant.experience, "3 ans");
assert.equal(form.cover_letter, "Bonjour,");
assert.equal(form.action, "https://tunisiejob.tn/jobs/6af2eb9f3501dc3380706677/apply/");

// --- candidate profile ---------------------------------------------------
const profileHtml = `
<html><body>
<main>
  <p>Profil complet à 62 %</p>
  <form method="post" action="/profile/candidate/">
    <input type="hidden" name="csrfmiddlewaretoken" value="csrf-profile">
    <input name="first_name" value="Ahmed">
    <input name="last_name" value="Ben Salah">
    <input name="email" value="candidate@example.com">
    <input name="phone_country_code" value="+216">
    <input name="phone" value="20123456">
    <select name="governorate"><option value="">Sélectionner un gouvernorat</option></select>
    <select name="location"><option value="">Sélectionner une localité</option></select>
    <input name="experience_years" value="3">
    <input name="desired_position" value="Développeur / Développeuse web">
    <input name="desired_salary" value="1800">
    <select name="availability">
      <option value="immediate" selected>Immédiate</option>
      <option value="negotiable">À négocier</option>
    </select>
    <input type="hidden" name="skills" value='["React","TypeScript","Node.js"]'>
    <input name="exp_title_0" value="Ingénieur informatique">
    <input name="exp_company_0" value="Example Travel Co">
    <input name="exp_start_0" value="2023-07">
    <input name="exp_end_0" value="">
    <textarea name="exp_description_0">Plateforme web React, tRPC, Drizzle.</textarea>
    <select name="edu_degree_0">
      <option value="">Diplôme</option>
      <option value="Ingénieur" selected>Ingénieur</option>
    </select>
    <input name="edu_school_0" value="Example Engineering School">
    <input name="edu_year_0" value="2025">
    <input name="edu_field_0" value="Génie Informatique">
    <input name="cert_name_0" value="TOEIC 700">
    <button name="delete_account" type="submit">Supprimer le compte</button>
  </form>
  <a href="/cv-generator/download/">Télécharger mon CV</a>
  <script>const currentLocation = "Sousse Khezama";</script>
</main>
</body></html>`;

const profile = parseProfilePage(profileHtml, "https://tunisiejob.tn/profile/candidate/");
assert.equal(profile.completion, 62);
assert.equal(profile.first_name, "Ahmed");
assert.equal(profile.last_name, "Ben Salah");
assert.equal(profile.location, "Sousse Khezama");
assert.equal(profile.phone, "20123456");
assert.equal(profile.availability, "immediate");
assert.deepEqual(profile.skills, ["React", "TypeScript", "Node.js"]);
assert.equal(profile.experiences.length, 1);
assert.equal(profile.experiences[0].company, "Example Travel Co");
assert.equal(profile.experiences[0].description, "Plateforme web React, tRPC, Drizzle.");
assert.equal(profile.education.length, 1);
assert.equal(profile.education[0].degree, "Ingénieur");
assert.equal(profile.education[0].school, "Example Engineering School");
assert.deepEqual(profile.certificates, ["TOEIC 700"]);
assert.equal(profile.delete_form_present, true);
assert.equal(profile.cv_url, "https://tunisiejob.tn/cv-generator/download/");

// --- applications page ---------------------------------------------------
const applicationsHtml = `
<html><body>
<main>
  <h1>Mes candidatures</h1>
  <p>2 candidatures envoyées</p>
  <div class="tj-candidature">
    <a href="/jobs/6af2eb9f3501dc3380706677/">Technicien Supérieur en Maintenance Industrielle</a>
    <span class="tj-societe">HR Learning</span>
    <span>Envoyée</span>
    <span>12 novembre 2026</span>
  </div>
  <div class="tj-candidature">
    <a href="/jobs/6af6d3ae3501dc338070e85a/">Créateur(trice) de contenu digital</a>
    <span class="tj-societe">Kivanova</span>
    <span>En attente</span>
    <span>2026-11-13</span>
  </div>
</main>
</body></html>`;

const applications = parseApplicationsPage(
  applicationsHtml,
  "https://tunisiejob.tn/mes-candidatures/",
);
assert.equal(applications.total, 2);
assert.equal(applications.rows.length, 2);
assert.equal(applications.rows[0].job_id, "6af2eb9f3501dc3380706677");
assert.equal(applications.rows[0].company, "HR Learning");
assert.equal(applications.rows[0].status, "Envoyée");
assert.equal(applications.rows[0].applied_at, "12 novembre 2026");
assert.equal(applications.rows[1].status, "En attente");
assert.equal(applications.rows[1].applied_at, "2026-11-13");

// An empty list page still carries the site navigation: those /jobs/ links are not
// applications (they appeared as two rows on 2026-11-26).
const emptyApplications = parseApplicationsPage(
  `<html><body>
    <nav>
      <a href="https://tunisiejob.tn/jobs/">Offres d'emploi</a>
      <a href="https://tunisiejob.tn/jobs/international/">International</a>
    </nav>
    <main><p>Aucune candidature pour le moment.</p></main>
  </body></html>`,
  "https://tunisiejob.tn/mes-candidatures/",
);
assert.equal(emptyApplications.rows.length, 0);

// A login saved while the server runs must be picked up (separate process: the jar path is read at import).
{
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "tj-jar-"));
  try {
    const out = execFileSync(process.execPath, [new URL("./jar-refresh.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1")], {
      env: { ...process.env, TUNISIEJOB_COOKIE_FILE: join(dir, "cookies.json") },
      encoding: "utf8",
    });
    assert.match(out, /jar refresh ok/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log("unit tests passed");
