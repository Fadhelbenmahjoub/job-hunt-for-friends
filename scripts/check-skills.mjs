#!/usr/bin/env node
// Validate .agents/skills/*/SKILL.md: frontmatter, name, sections, index entry.
//
//   npm run check:skills
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = path.join(root, ".agents", "skills");
const guidePath = path.join(root, "docs", "SKILLS.md");
const REQUIRED = ["## When to use", "## Steps", "## Verification", "## Pitfalls"];

if (!fs.existsSync(skillsDir)) {
  console.error(`No skills folder at ${skillsDir}`);
  process.exit(1);
}

const guide = fs.existsSync(guidePath) ? fs.readFileSync(guidePath, "utf8") : "";
const folders = fs
  .readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const rows = [];
let failed = false;

for (const folder of folders) {
  const file = path.join(skillsDir, folder, "SKILL.md");
  const problems = [];
  if (!fs.existsSync(file)) {
    problems.push("SKILL.md missing");
  } else {
    const text = fs.readFileSync(file, "utf8");
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!front) problems.push("no YAML frontmatter");
    const name = /^name:\s*(.+)$/m.exec(front?.[1] ?? "")?.[1]?.trim();
    const description = /^description:\s*(.+)$/m.exec(front?.[1] ?? "")?.[1]?.trim();
    if (!name) problems.push("frontmatter name missing");
    else if (name !== folder) problems.push(`name "${name}" != folder "${folder}"`);
    if (!description) problems.push("frontmatter description missing");
    for (const heading of REQUIRED) {
      if (!text.includes(heading)) problems.push(`missing "${heading}"`);
    }
    if (text.split(/\r?\n/).length < 15) problems.push("body too short to be a procedure");
    if (guide && !guide.includes(`\`${folder}\``)) problems.push("not listed in docs/SKILLS.md index");
  }
  rows.push({ skill: folder, state: problems.length ? `FAILED: ${problems.join("; ")}` : "ok" });
  if (problems.length) failed = true;
}

console.table(rows);
if (failed) {
  console.error("\nFix the skills above; the guide is docs/SKILLS.md.");
  process.exit(1);
}
console.log(`\n${rows.length} skill(s) valid.`);
