// Offline unit tests: pure parsing only, no network, no browser.
import assert from "node:assert/strict";
import { diffFields, parseMetiers, parseSoftSkills, pickInfoPerso, summariseMenu, unwrap } from "../dist/domain/parse.js";

// unwrap: every API answer is { data: ... }
assert.deepEqual(unwrap({ data: { a: 1 } }), { a: 1 });
assert.deepEqual(unwrap({ message: "ok" }), { message: "ok" });

// personal information: trimmed, typed, missing fields null
const info = pickInfoPerso({
  data: {
    _id: "abc",
    adresse: "  Avenue El Amine Chabbi, Tunis ",
    code_postal: 4051,
    localite: "Tunis",
    observation: "",
    email: "test@example.com",
    telephone: "20123456",
    date_naissance: "2000-04-03T00:00:00.000Z",
    handicap: null,
    permis: false,
    cin_fichier: "/app/files/files/cin/x.jpg",
    isValid: true,
    updatedAt: "2026-11-26T00:50:39.196Z",
  },
});
assert.equal(info.adresse, "Avenue El Amine Chabbi, Tunis");
assert.equal(info.code_postal, 4051);
assert.equal(info.observation, null);
assert.equal(info.handicap, null);
assert.equal(info.permis, false);
assert.equal(info.isValid, true);
assert.equal(pickInfoPerso({ data: null }), null);
assert.equal(pickInfoPerso({}), null);

// menu: sections with their entries, completeness only when every section has one
const menu = summariseMenu({
  data: [
    { label: "Informations personnelles", section: "info_perso", items: [] },
    { label: "Etudes et diplômes", section: "etude", items: [{ id: "1", label: "DIPLOME" }] },
  ],
});
assert.equal(menu.sections.length, 2);
assert.equal(menu.sections[1].items[0].label, "DIPLOME");
assert.equal(menu.complete, false);
assert.equal(summariseMenu({ data: [{ label: "A", section: "a", items: [{ id: "1", label: "x" }] }] }).complete, true);
assert.deepEqual(summariseMenu({ data: null }).sections, []);

// diff: only real changes, and numbers compared as text
const changes = diffFields(
  { adresse: "Rue A", code_postal: "4070", localite: "Tunis" },
  { adresse: "Rue A", code_postal: "4051", localite: "Tunis " },
);
assert.deepEqual(changes.map((change) => change.field), ["code_postal", "localite"]);
assert.equal(changes[0].before, "4070");
assert.equal(changes[0].after, "4051");
assert.deepEqual(diffFields({ a: "x" }, { a: "x" }), []);

// desired trades: the API answers data: [[{...}]] (one inner array per trade)
const jobs = parseMetiers({
  data: [
    [
      {
        appellation_code: "21774",
        appellation_label: "Développeur(euse) backend / frontend",
        competence_savoir_faire_labels: ["Gérer les versions et les configurations"],
        competence_savoir_labels: ["Architecture web et microservices", "Bases de données : MySQL"],
        is_validated: false,
      },
    ],
  ],
});
assert.equal(jobs.length, 1);
assert.equal(jobs[0].code, "21774");
assert.deepEqual(jobs[0].savoir_faire, ["Gérer les versions et les configurations"]);
assert.equal(jobs[0].savoirs.length, 2);
assert.equal(jobs[0].validated, false);
assert.deepEqual(parseMetiers({ data: [] }), []);

// soft skills: ids mapped to the catalogue labels, unknown ids kept with a null label
const soft = parseSoftSkills(
  { data: ["k1", "k2", "missing"] },
  { data: { items: [{ key: "k1", value: "Rigueur et précision" }, { key: "k2", value: "Travail d’équipe" }] } },
);
assert.deepEqual(soft, [
  { id: "k1", label: "Rigueur et précision" },
  { id: "k2", label: "Travail d’équipe" },
  { id: "missing", label: null },
]);
assert.deepEqual(parseSoftSkills({ data: [] }, null), []);

console.log("unit tests passed");
