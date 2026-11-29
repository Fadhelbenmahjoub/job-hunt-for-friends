// Offline unit tests: everything runs against a throwaway data folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hub-unit-"));
const data = path.join(tmp, "data");
const docs = path.join(tmp, "docs");
const cv = path.join(tmp, "cv", "current");
for (const dir of [path.join(data, "profile"), path.join(data, "receipts", "keejob"), path.join(data, "receipts", "public-sector"), docs, cv]) {
  fs.mkdirSync(dir, { recursive: true });
}
process.env.HUB_DATA_DIR = data;
process.env.HUB_DOCUMENTS_DIR = docs;
process.env.HUB_CV_DIR = cv;

fs.writeFileSync(
  path.join(data, "profile", "applicant-profile.md"),
  [
    "# Profile",
    "",
    "## 1. Identity",
    "",
    "| Field | Value |",
    "|---|---|",
    "| Full name | Test **CANDIDATE** |",
    "| CIN | 01234567 |",
    "| CIN issued | 01/01/2026, Tunis |",
    "| Passport | X000000 |",
    "",
    "## 2. Contact",
    "",
    "| Field | Value |",
    "|---|---|",
    "| Email | test@example.com |",
    "| Notes | a \\| b |",
    "",
  ].join("\n"),
);
fs.writeFileSync(
  path.join(data, "tracker.md"),
  [
    "# Tracker",
    "",
    "Last updated: 2026-01-01",
    "",
    "## Summary",
    "",
    "| # | ID | Institution | Position | Deadline | Status |",
    "|---|----|-------------|----------|----------|--------|",
    "| 1 | A-1 | Bank A | Engineer | 2026-11-23 23:59 | Submitted |",
    "| 2 | B-1 | Office B | Analyst | 2026-10-01 | Submitted |",
    "| 3 | C-1 | Office C | Dev | none | Parked |",
    "",
  ].join("\n"),
);
// A legacy receipt (no portal, no schema_version) and a saved PDF receipt.
fs.writeFileSync(
  path.join(data, "receipts", "keejob", "2026-11-14-job-1-ACME.json"),
  JSON.stringify({
    site: "https://www.keejob.com",
    job: { id: 1, title: "Développeur Full Stack", company: "ACME Tunisie", url: "https://www.keejob.com/offres-emploi/1/x/?utm_source=a" },
    application: { submitted_at: "2026-11-14", status: "En attente" },
  }),
);
fs.writeFileSync(path.join(data, "receipts", "public-sector", "RadioTunisie-2026 - مهندس أول - 613737.pdf"), "%PDF");
fs.writeFileSync(path.join(docs, "passport.pdf"), "%PDF");
fs.writeFileSync(path.join(docs, "mystery.pdf"), "%PDF");
fs.writeFileSync(path.join(cv, "My CV.pdf"), "%PDF");
fs.writeFileSync(
  path.join(data, "profile", "documents.json"),
  JSON.stringify({ documents: { "PASSPORT.pdf": { kind: "identity", description: "Passport scan" } } }),
);

const { parseTables, splitRow } = await import("../dist/util/markdown.js");
const { getProfile, HIDDEN, isSensitiveField } = await import("../dist/domain/profile.js");
const { listDocuments, classify } = await import("../dist/domain/documents.js");
const apps = await import("../dist/domain/applications.js");
const { parseDeadlines, getTracker, parseTrackerApplications } = await import("../dist/domain/tracker.js");

// markdown
assert.deepEqual(splitRow("| a | b \\| c |"), ["a", "b | c"]);
assert.equal(parseTables("| x | y |\n|---|---|\n| 1 | 2 |\n\ntext").at(0).rows.length, 1);

// profile: sensitive numbers hidden by default, decoration stripped
assert.equal(isSensitiveField("CIN"), true);
assert.equal(isSensitiveField("CIN issued"), false);
assert.equal(isSensitiveField("Passport expiry"), false);
const masked = getProfile({});
const identity = masked.sections.find((section) => section.section === "Identity");
assert.equal(identity.fields.find((field) => field.field === "Full name").value, "Test CANDIDATE");
assert.equal(identity.fields.find((field) => field.field === "CIN").value, HIDDEN);
assert.equal(identity.fields.find((field) => field.field === "CIN issued").value, "01/01/2026, Tunis");
assert.ok(!JSON.stringify(masked).includes("01234567"));
const open = getProfile({ field: "cin", includeSensitive: true });
assert.equal(open.sections[0].fields[0].value, "01234567");
assert.equal(getProfile({ section: "contact" }).sections[0].fields[1].value, "a | b");

// documents: catalog wins, heuristics fill in, CV folder is always "cv"
const documents = listDocuments();
const passport = documents.find((document) => document.file === "passport.pdf");
assert.equal(passport.kind, "identity");
assert.equal(passport.description, "Passport scan");
assert.equal(passport.catalogued, true);
assert.equal(documents.find((document) => document.file === "mystery.pdf").kind, "other");
assert.equal(documents.find((document) => document.file === "My CV.pdf").kind, "cv");
assert.equal(listDocuments({ kind: "identity" }).length, 1);
assert.equal(classify("Diplômes BAC.pdf").kind, "diploma");
assert.equal(classify("relevees des notes.pdf").kind, "transcript");
assert.ok(path.isAbsolute(passport.path));

// applications: legacy receipts get their portal from the folder
let records = apps.collectApplications();
assert.equal(records.length, 2);
const legacy = records.find((record) => record.receipt_type === "json");
assert.equal(legacy.portal, "keejob");
assert.equal(legacy.job_id, "1");
const pdf = records.find((record) => record.receipt_type === "document");
assert.equal(pdf.portal, "public-sector");
assert.equal(pdf.company, "RadioTunisie");
assert.equal(pdf.job_id, "613737");
assert.deepEqual(apps.parseDocumentReceiptName("Vneuron-2026 - Cyber Security Analyst - submitted.pdf"), {
  company: "Vneuron",
  title: "Cyber Security Analyst",
  reference: "submitted",
});

// duplicate detection: accent/case-insensitive, url tracking params ignored
assert.equal(apps.findApplications(records, { company: "acme", title: "developpeur full stack" })[0].match, "same company and title");
assert.equal(apps.findApplications(records, { url: "https://www.keejob.com/offres-emploi/1/x/" })[0].match, "same url");
assert.equal(apps.findApplications(records, { company: "ACME", title: "Comptable" })[0].match, "same company, different title");
assert.equal(apps.findApplications(records, { company: "Nobody" }).length, 0);
assert.throws(() => apps.findApplications(records, {}), /at least one/);
assert.equal(apps.filterApplications(records, { portal: "keejob" }).length, 1);
assert.equal(apps.filterApplications(records, { query: "radiotunisie" }).length, 1);
assert.throws(() => apps.filterApplications(records, { since: "not-a-date" }), /Invalid/);

// record_application: receipt + tracker row, then refuses the duplicate
const recorded = apps.recordApplication({
  channel: "email",
  company: "Wifak Bank",
  title: "Développeur Full Stack",
  sent_to: "jobs@example.com",
  deadline: "2026-11-16",
  documents: ["cv.pdf"],
});
assert.ok(fs.existsSync(recorded.receipt.json));
assert.ok(fs.existsSync(recorded.receipt.text));
assert.equal(recorded.tracker.appended, true);
const saved = JSON.parse(fs.readFileSync(recorded.receipt.json, "utf8"));
assert.equal(saved.portal, "email");
assert.equal(saved.schema_version, 1);
assert.equal(saved.application.sent_to, "jobs@example.com");
const tracker = fs.readFileSync(path.join(data, "tracker.md"), "utf8");
assert.match(tracker, /Auto-recorded applications/);
assert.match(tracker, /\| Email \| Wifak Bank \|/);
assert.match(tracker, /\(receipts\/email\//);
assert.throws(
  () => apps.recordApplication({ channel: "direct", company: "wifak bank", title: "developpeur full stack" }),
  (error) => error.code === "ALREADY_APPLIED",
);
// same company, other role is allowed
apps.recordApplication({ channel: "direct", company: "Wifak Bank", title: "Data Engineer" });
records = apps.collectApplications();
assert.equal(records.length, 4);
const stats = apps.applicationStats(records);
assert.equal(stats.total, 4);
assert.equal(stats.by_portal.email, 1);
assert.equal(stats.by_portal.direct, 1);

// One submission, two files: a saved portal PDF becomes evidence on the hub JSON
// for the same reference, not a second application (CGA registration 262, 2026-11-23).
apps.recordApplication({
  channel: "public-sector",
  company: "RadioTunisie",
  title: "مهندس أول",
  reference: "613737",
  allow_duplicate: true, // the PDF receipt already records this same submission
});
fs.writeFileSync(path.join(data, "receipts", "public-sector", "Jemmal-2026 - واضع برامج - 613739.pdf"), "%PDF");
records = apps.collectApplications();
assert.equal(records.length, 5);
const merged = records.find((record) => record.job_id === "613737");
assert.equal(merged.receipt_type, "json");
assert.ok(merged.evidence && merged.evidence.endsWith("613737.pdf"));
const mergedStats = apps.applicationStats(records);
assert.equal(mergedStats.total, 5);
assert.equal(mergedStats.by_portal["public-sector"], 2);
// A PDF with no JSON twin stays a document receipt of its own.
assert.equal(records.filter((record) => record.receipt_type === "document").length, 1);

// tracker: deadlines parsed, closed ones flagged
const deadlines = parseDeadlines(fs.readFileSync(path.join(data, "tracker.md"), "utf8"), new Date("2026-11-15T10:00:00+01:00"));
assert.equal(deadlines.length, 2);
assert.equal(deadlines[0].id, "B-1");
assert.equal(deadlines[0].status, "closed");
assert.equal(deadlines[1].institution, "Bank A");
assert.notEqual(deadlines[1].status, "closed");
assert.ok(deadlines[1].days_remaining >= 8);
assert.ok(getTracker({ section: "summary" }).content.includes("Bank A"));
assert.throws(() => getTracker({ section: "nope" }), (error) => error.code === "NOT_FOUND");

// Applications that exist only in the hand-written tracker must be visible to the
// duplicate check: a bank and OTD were reported "not applied" on 2026-11-23
// although both summary rows said Submitted.
const realWorldTracker = [
  "## Summary",
  "",
  "| # | ID | Institution | Position | Reference | Deadline | Applied | Status |",
  "|---|----|-------------|----------|-----------|----------|---------|--------|",
  "| 1 | BH-2026-10 | a bank | Ingénieur Système | `recrut_bh_10` | 2026-11-23 23:59 | 2026-11-14 | Submitted - dossier **BH26-018033** |",
  "| 2 | NEW-2026-DEV | Office C | Développeur | `42` | 2026-12-01 | - | Prepared, not submitted |",
  "",
  "## Planned - prepared but not yet submitted",
  "",
  "| Institution | Position | Deadline | Status |",
  "|---|---|---|---|",
  "| Bank D | Data Engineer | 2026-12-05 | not submitted |",
  "",
].join("\n");
const handWritten = parseTrackerApplications(realWorldTracker);
assert.equal(handWritten.length, 1);
assert.equal(handWritten[0].id, "BH-2026-10");
assert.equal(handWritten[0].company, "a bank");
assert.equal(handWritten[0].title, "Ingénieur Système");
assert.equal(handWritten[0].reference, "recrut_bh_10");
assert.equal(handWritten[0].applied_at, "2026-11-14");
assert.match(String(handWritten[0].status), /Submitted/);
// The fixture tracker above gains two applications: A-1 and B-1 are submitted, C-1 is parked.
const legacyRecords = apps.trackerApplicationRecords();
assert.equal(legacyRecords.length, 2);
assert.deepEqual(legacyRecords.map((record) => record.portal), ["tracker", "tracker"]);
const handWrittenMatch = apps.findApplications([...records, ...legacyRecords], { company: "Bank A", title: "Engineer" });
assert.equal(handWrittenMatch[0].portal, "tracker");
assert.equal(handWrittenMatch[0].match, "same company and title");
assert.equal(apps.findApplications([...records, ...legacyRecords], { company: "Office C" }).length, 0);

// reconcileApplications: the site row <-> receipt pairing behind observe_portal_applications.
const { reconcileApplications, backfilledSiteId, isBackfillForPortal } = await import("../dist/domain/observe.js");
const directRec = (job_id, url) => ({
  portal: "direct", job_id, title: null, company: null, location: null, url, status: "submitted", applied_at: null,
  receipt: "d.json", receipt_type: "json",
});
const tanitHost = "tanitjobs.com";
const tj = "https://www.tanitjobs.com/job/2066378/developpeur/";
assert.equal(isBackfillForPortal(directRec("2066378", tj), "tanitjobs:", tanitHost), true);
assert.equal(backfilledSiteId(directRec("2066378", tj), "tanitjobs:", tanitHost), "2066378");
assert.equal(backfilledSiteId(directRec("tanitjobs:2066378", tj), "tanitjobs:", tanitHost), "2066378");
assert.equal(backfilledSiteId(directRec(null, "https://www.tanitjobs.com/job/2075290/ingenieur/"), "tanitjobs:", tanitHost), "2075290");
assert.equal(isBackfillForPortal(directRec("1234567", "https://employer.example/job/1234567"), "tanitjobs:", tanitHost), false);
const rec = (job_id, title, company, receipt) => ({
  portal: "keejob", job_id, title, company, location: null, url: null, status: "sent", applied_at: null, receipt, receipt_type: "json",
});
assert.equal(backfilledSiteId(rec("250098", "Ingénieur IA", "ACME", "a.json"), "tanitjobs:", tanitHost), "250098");
// Keejob: one site row (application id 12799937), two receipts for the same job written 10 s apart (2026-11-19).
let result = reconcileApplications(
  [{ id: "12799937", title: "Ingénieur IA", company: "ACME CREATIVE", url: null, date: "19/11/2026", status: null }],
  [rec("250098", "Ingénieur IA", "ACME CREATIVE", "a.json"), rec("250098", "Ingénieur IA", "ACME CREATIVE", "b.json")],
);
assert.equal(result.duplicateReceipts.length, 1);
assert.deepEqual(result.duplicateReceipts[0].receipts, ["a.json", "b.json"]);
assert.equal(result.notSeenOnSite.length, 0, "a duplicated receipt is not a missing application");
assert.equal(result.unrecorded.length, 0);
// Exact ids beat the company+title fallback: three postings of one role are three applications, not duplicates.
result = reconcileApplications(
  [
    { id: "2075290", title: "Ingénieur Python / IA", company: "Globex Consulting", url: null, date: null, status: null },
    { id: "2075291", title: "Ingénieur Python / IA", company: "Globex Consulting", url: null, date: null, status: null },
  ],
  [rec("2075290", "Ingénieur Python / IA", "Globex Consulting", "p0.json"), rec("2075291", "Ingénieur Python / IA", "Globex Consulting", "p1.json")],
);
assert.equal(result.duplicateReceipts.length, 0);
assert.equal(result.unrecorded.length, 0);
assert.equal(result.notSeenOnSite.length, 0);
// A site row with no receipt is unrecorded; a receipt the site does not list is not seen on site.
result = reconcileApplications(
  [{ id: "2066378", title: "Développeur informatique intermédiaire", company: "Umbrella commercial", url: null, date: null, status: null }],
  [rec("2073059", "Développeur Python IA", "Initech", "c.json")],
);
assert.equal(result.unrecorded.length, 1);
assert.equal(result.notSeenOnSite.length, 1);

fs.rmSync(tmp, { recursive: true, force: true });
console.log("unit tests passed");
