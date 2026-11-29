# Skills: how this workspace teaches itself

A skill is a short, verified procedure that an agent can load before doing a
task it has already got wrong once. Skills live in `.agents/skills/<name>/SKILL.md`
so OpenCode, Kilo and Freebuff all find them, and they are plain Markdown with YAML
frontmatter — no build step.

This document is the guide. `docs/LEARNINGS.md` holds dated facts; a skill holds
the *procedure* that turns those facts into behaviour. Do not duplicate one in
the other.

## When to write a skill

Write one when all three are true:

1. the task will happen again (applying on an ATS, saving a receipt, sweeping a
   board);
2. the correct procedure is not obvious from the code alone;
3. you have **verified** it live, at least once.

Never write a skill from a guess. A skill that says "click X" because X looked
right in the DOM is worse than no skill.

## Format

```markdown
---
name: kebab-case-name
description: One sentence: what it does and when to use it.
---

## When to use
## Prerequisites
## Steps
## Verification
## Pitfalls
```

Rules:

- `name` must equal the folder name.
- `description` is the trigger; write it so an agent can decide from it alone.
- Steps are imperatives with concrete selectors, tool names and paths.
- Verification is a check that fails loudly, not "looks right".
- Pitfalls are the mistakes actually made, not hypothetical ones.

## How to add one

1. Do the task and verify it.
2. Add the dated fact to `docs/LEARNINGS.md`.
3. Write `.agents/skills/<name>/SKILL.md`.
4. Run `npm run check:skills` — it fails on missing frontmatter, name mismatch,
   missing sections or an empty body.
5. Add the skill to the index in this file.
6. Commit both together.

## Index

| Skill | Use it when |
|---|---|
| `bayt-easy-apply` | Applying on a Bayt in-site form |
| `zoho-recruit-apply` | Applying on a Zoho Recruit / FreshTeam page |
| `workable-apply` | Applying on jobs.workable.com |
| `browser-isolation` | Driving the controlled Chrome from more than one server |
| `application-records` | Recording a submission so the history stays true |
| `api-probe` | Finding and proving a site's JSON endpoint before scraping or building |

## Revising a skill

A skill that failed once is not automatically wrong; a skill that failed twice is.
When you revise one, add a line to `docs/LEARNINGS.md` saying what changed and why,
and keep the old pitfall unless it is proven false — deleting the lesson is how the
same bug comes back.
