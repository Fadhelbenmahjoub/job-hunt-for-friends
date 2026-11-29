import assert from "node:assert/strict";
import { parseList, parseDetail } from "../dist/domain/parse.js";
import { extractDeadlineFromText, computeStatus } from "../dist/domain/deadline.js";

const cardHtml = `
<div data-concours-list>
  <article data-concours data-gov data-level="ingenieur" data-sector="public" data-employer="cetec" data-deadline="2026-11-27" data-posted="2026-11-20" data-positions="3">
    <p><bdi>CETEC</bdi></p>
    <h2><a href="/fr/concours/cetec-2026-333/">مناظرة مهندس أول هندسة مدنية 2026</a></h2>
    <span class="badge badge-open">Ouvert</span>
    <svg class="lucide lucide-calendar-clock"></svg><span>Date limite : 27 nov. 2026</span>
    <svg class="lucide lucide-graduation-cap"></svg><span>Ingénieur</span>
    <time datetime="2026-11-20">20 nov. 2026</time>
  </article>
</div>`;
const cards = parseList(cardHtml);
assert.equal(cards.length, 1);
assert.equal(cards[0].employer, "CETEC");
assert.equal(cards[0].level, "ingenieur");
assert.equal(cards[0].deadline, "2026-11-27");
assert.equal(cards[0].positions, 3);
assert.ok(cards[0].url.endsWith("/fr/concours/cetec-2026-333/"));
// The status is computed against the real clock, so pin it to the deadline rule
// instead of a fixed label (a hardcoded "closing_soon" went stale on 2026-11-28).
assert.equal(cards[0].status, computeStatus(cards[0].deadline).status);

const detailHtml = `
<main>
  <h1>مناظرة مهندس أول</h1>
  <p>Date limite : 27 nov. 2026</p>
  <p>Niveau Ingénieur Secteur Fonction publique</p>
  <a href="https://www.concours.gov.tn/P1/index31.aspx?id=381">Consulter l’avis officiel</a>
  <h2>Texte de l'avis officiel</h2><p>معلومات المناظرة</p>
  <h2>Conditions</h2><p>Niveau minimum Ingénieur</p>
</main>`;
const detail = parseDetail(detailHtml, cards[0]);
assert.ok(detail);
assert.equal(detail.deadline, "2026-11-27");
assert.equal(detail.apply_links.length, 1);
assert.ok(detail.official_text.includes("معلومات المناظرة"));

const d = extractDeadlineFromText("Date limite : 3 déc. 2026", "content", new Date("2026-11-25T00:00:00Z"));
assert.equal(d?.iso, "2026-12-03");
assert.equal(extractDeadlineFromText("Date limite non précisée", "content"), null);
assert.equal(computeStatus(null).status, "unknown");
assert.equal(computeStatus("2026-11-25", new Date("2026-11-25T00:00:00Z")).status, "closing_soon");

console.log("unit tests passed");