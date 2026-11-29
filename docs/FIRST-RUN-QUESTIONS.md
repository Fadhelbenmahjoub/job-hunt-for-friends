# First run: what to ask the human

The agent fills `work applications\profile\applicant-profile.md` from the CV and these
questions. Every form answer and cover letter later comes **only** from that file and the CV,
so a gap here becomes a question in the middle of an application.

How to ask:

- **Read the CV first.** Do not ask what it already says. Instead, show a short summary of what
  you read and ask the human to confirm it.
- Go section by section, a few questions at a time, in the human's language.
- Write each answer into the matching section of the profile as you go. If the human does not
  know or does not want to answer, write `ask` as the value. Never leave a guess.
- At the end, show the whole filled profile and fix what they correct.
- Answers go **only** in the private data folder, never in this repository.

---

## A. Identity and contact (section "1. Quick application fill table")

1. Full name exactly as on the ID card. If forms are in Arabic too, also in Arabic.
2. Sex, date of birth, place of birth, nationality. Application forms often require these.
3. Phone number **with country code**, and the email address to use for applications.
4. City and full address (some forms require it), and whether they would relocate.
5. LinkedIn, GitHub or portfolio links they want shown.
6. ID card and passport numbers: ask **only if** they want the agent to fill public-sector
   forms. These fields stay hidden unless a form needs them, and are never copied anywhere else.

## B. CVs and documents (section "8. CVs and documents")

7. Which CV files are current, and in which languages. Confirm they are in the CV folder under
   the names given in `GETTING-STARTED.md`.
8. Which diploma, transcript, ID or certificate scans exist, and where. Put them in the documents
   folder and describe each in `profile\documents.json`.

## C. Education, experience, skills (sections "2. Education" to "4. Skills and languages")

9. Degrees: title, school, city, start and end years, status (finished or in progress). Grades
   or ranking only if they are on a document. Never estimate one.
10. For each job or project worth citing: company, role, dates, **what they built themselves**,
    the stack, and one concrete result (a number, users, scale). Letters may only use these facts.
11. Main skills, and the ones they **do not** want to be hired for (for example "no more
    WordPress").
12. Languages with levels, plus test names, scores and dates if any.

## D. What they are looking for (section "5. Job preferences")

13. Target job titles and seniority (junior, mid, senior).
14. Countries and cities; on-site, hybrid or remote; willing to relocate?
15. Contract types: permanent, fixed-term, freelance, internship (SIVP/PFE in Tunisia),
    part-time.
16. **Minimum salary**: amount, currency, per month or per year, net or gross. Forms ask this
    constantly, and the agent must never invent it.
17. Earliest start date and notice period.
18. Work permits or visas held (for jobs abroad).
19. Sectors or companies to **never** apply to (current employer, a company they left, a
    sector they refuse).

## E. How the agent should work for them (section "6. How the agent works for me")

20. Approval: should every application be shown before sending (the default and the
    recommendation), or may some kinds be sent once a template is approved? Applying is
    irreversible either way.
21. Cover letter language(s), tone and length; the exact signature block.
22. A daily or weekly limit on applications, and a minimum fit level below which to skip.
23. Which job sites they already have accounts on, and which they want added.
24. Is a mailbox connected for confirmations (optional, see `GETTING-STARTED.md` step 6)?
    If not, the agent prepares emails and the human sends them.

## F. Recruiter questions (section "7. Recruiter questions")

Ask these once and save the answers, because forms ask them again and again:

25. "Why are you looking / why leaving your current job?" in one or two sentences, in their words.
26. "Expected salary": the answer to give (this can differ from the minimum in D).
27. "Notice period / availability" as written in forms.
28. "Do you have a driving licence / a car?"
29. "Are you willing to travel?"
30. Anything they were already asked in interviews and want answered the same way every time.

---

**When a later form asks something new:** stop, ask the human, and offer to save the answer
in section 7 so it is never asked twice.
