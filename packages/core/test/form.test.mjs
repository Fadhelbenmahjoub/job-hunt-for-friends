import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { FORM_SNAPSHOT_SCRIPT, dateInputScript, fillableFields, forwardButton, planFormStep, stripDialCode } from "../lib/form.js";
import { closedFormConfirmation, detectAccountWall, emailVerificationNeeded, runManualApply } from "../lib/manual.js";
import { classifyFormStep } from "../lib/form.js";

const FIELD = (over = {}) => ({
  index: 0,
  kind: "text",
  selector: "[data-mcp-target=\"mcp0\"]",
  name: null,
  id: null,
  question: "",
  placeholder: "",
  required: false,
  value: "",
  options: [],
  ...over,
});

test("one label over amount, currency and period gets three addressable questions", () => {
  const snapshot = {
    fields: [
      FIELD({ kind: "text", question: "Expected Salary:", required: true, name: "a" }),
      FIELD({ kind: "select", question: "Expected Salary:", required: true, name: "b", options: [{ label: "Select", value: "" }, { label: "Euro", value: "e" }, { label: "United States dollar", value: "u" }, { label: "Tunisian dinar", value: "t" }] }),
      FIELD({ kind: "select", question: "Expected Salary:", required: true, name: "c", options: [{ label: "Hourly", value: "h" }, { label: "Monthly", value: "m" }, { label: "Yearly", value: "y" }] }),
    ],
    buttons: [],
  };
  const plan = planFormStep(snapshot, [
    { question_contains: "expected salary (amount)", answer: "1400" },
    { question_contains: "expected salary (currency)", answer: "United States dollar" },
    { question_contains: "expected salary (period)", answer: "Monthly" },
  ]);
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.actions.map((a) => a.action), ["fill", "select", "select"]);
  assert.equal(plan.actions[0].value, "1400");
  assert.equal(plan.actions[1].option.value, "u");
  assert.equal(plan.actions[2].option.value, "m");
  // a field that is alone under its label keeps its plain question
  const single = planFormStep({ fields: [FIELD({ question: "City", required: true })], buttons: [] }, []);
  assert.equal(single.missing[0].question, "City");
});

test("a long currency list with unusual names is still recognised as the currency", () => {
  const names = ["Barbados dollar", "Guatemalan Quetzal", "Hong Kong Dollar", "South Korean Won", "Kuwaiti Dinar", "Sri Lankan Rupee", "Libyan Dinar", "Euro", "United States dollar", "Tunisian dinar", "Pound sterling", "Swiss Franc", "Japanese Yen", "UAE Dirham", "Saudi Riyal", "Qatari Riyal", "Bahraini Dinar", "Omani Rial", "Jordanian Dinar", "Egyptian Pound", "Moroccan Dirham"];
  const select = (name, labels) => FIELD({ kind: "select", question: "Remuneration:", required: true, name, options: labels.map((label) => ({ label, value: label })) });
  const plan = planFormStep({
    fields: [FIELD({ kind: "text", question: "Remuneration:", required: true, name: "a" }), select("b", names), select("c", ["Hourly", "Daily", "Weekly", "Monthly", "Yearly"])],
    buttons: [],
  }, [
    { question_contains: "remuneration (amount)", answer: "0" },
    { question_contains: "remuneration (currency)", answer: "United States dollar" },
    { question_contains: "remuneration (period)", answer: "Monthly" },
  ]);
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.actions[1].option.label, "United States dollar");
  assert.equal(plan.actions[2].option.label, "Monthly");
});

test("a read-only date picker gets the date through the picker, from a day/month/year answer", () => {
  const run = (element, answer) =>
    JSON.parse(JSON.stringify(vm.runInNewContext(dateInputScript("[data-x]", answer), {
      document: { querySelector: () => element },
      Event: class { constructor(type) { this.type = type; } },
      HTMLInputElement: { prototype: Object.defineProperty({}, "value", { set(v) { this._v = v; }, get() { return this._v; } }) },
    })));
  const set = [];
  const picker = { value: "", _flatpickr: { setDate(date, trigger) { set.push([date.getFullYear(), date.getMonth() + 1, date.getDate(), trigger]); picker.value = "2000-04-03"; } } };
  assert.deepEqual(run(picker, "03/04/2000"), { ok: true, value: "2000-04-03" });
  assert.deepEqual(set, [[2000, 4, 3, true]]);
  set.length = 0;
  run(picker, "2000-04-03");
  assert.deepEqual(set, [[2000, 4, 3, true]]);
  assert.equal(run(picker, "31/02/2000").ok, false);
  assert.equal(run(picker, "May 9th").ok, false);
});

test("the Manatal thank-you page counts as submitted and its sentence is kept", () => {
  const text = "Company Website\nBackend Developer\n Doha, Qatar\n\nThank you for your application!\n\nYour application was successfully submitted.\n\nPowered by Manatal";
  assert.equal(classifyFormStep("https://www.careers-page.com/x/job/1/apply", text), "submitted");
  assert.match(closedFormConfirmation({ body_text: text }), /Thank you for your application/);
  assert.match(closedFormConfirmation({ body_text: "Back to jobs" }), /no explicit message/);
});

test("a consent checkbox that is already ticked is left alone, never unticked", () => {
  const box = (selected) => FIELD({ kind: "checkbox", question: "consent", required: true, name: "consent", options: [{ label: "I agree to the privacy policy", value: "1", selected, selector: "[data-mcp-target=\"c\"]" }] });
  const answers = [{ question_contains: "privacy policy", answer: "yes" }];
  assert.equal(planFormStep({ fields: [box(true)], buttons: [] }, answers).actions[0].action, "skip");
  assert.equal(planFormStep({ fields: [box(false)], buttons: [] }, answers).actions[0].action, "click");
  const radio = FIELD({ kind: "radio", question: "Relocate?", required: true, name: "r", options: [{ label: "Yes", value: "y", selected: true, selector: "a" }, { label: "No", value: "n", selected: false, selector: "b" }] });
  assert.equal(planFormStep({ fields: [radio], buttons: [] }, [{ question_contains: "relocate", answer: "Yes" }]).actions[0].action, "skip");
});

test("a text box under an opacity-0 overlay is not a field, but a styled checkbox still is", () => {
  const script = FORM_SNAPSHOT_SCRIPT;
  assert.match(script, /Number\.parseFloat\(style\.opacity\) < 0\.05/);
  assert.match(script, /\['checkbox', 'radio', 'file'\]\.includes\(kind\)/);
  assert.match(script, /requiredMark = \/\\\*\\s\*\(\?:required\)\?\\s\*\$\/i/);
});

test("a Teamtailor 'verify your email' page is pending, not submitted", () => {
  const page = {
    url: "https://careers.hooli.example/jobs/8765356-backend-engineer/applications/email_verification_needed",
    body_text: "Verify your email We’ve sent you an email. Please click the verification link in the email to complete your application.",
  };
  assert.equal(emailVerificationNeeded(page), true);
  assert.equal(emailVerificationNeeded({ url: "https://x.test/thanks", body_text: "Thank you for your application!" }), false);
  assert.notEqual(classifyFormStep(page.url, page.body_text), "submitted");
});

test("a picture captcha field is reported as a captcha, not as a question to answer", () => {
  assert.match(FORM_SNAPSHOT_SCRIPT, /imageCaptcha = true;/);
  assert.match(FORM_SNAPSHOT_SCRIPT, /captcha: imageCaptcha \|\|/);
  assert.match(FORM_SNAPSHOT_SCRIPT, /type below image/);
});

test("a phone box that already shows its dial code gets the national number", () => {
  assert.equal(stripDialCode("+216 20 123 456", "216"), "20 123 456");
  assert.equal(stripDialCode("00216-20123456", "216"), "20123456");
  assert.equal(stripDialCode("+216 20 123 456", null), "+216 20 123 456");
  assert.equal(stripDialCode("20 123 456", "216"), "20 123 456");
  assert.equal(stripDialCode("+33 6 12 34 56 78", "216"), "+33 6 12 34 56 78");
  const plan = planFormStep({ fields: [FIELD({ kind: "text", question: "Mobile", required: true, dialCode: "216" })], buttons: [] }, [{ question_contains: "mobile", answer: "+216 20 123 456" }]);
  assert.equal(plan.actions[0].value, "20 123 456");
});

test("a multiple select takes every option the answer names", () => {
  const languages = ["Arabic", "English", "French", "German", "Italian"].map((label) => ({ label, value: label.slice(0, 2).toLowerCase() }));
  const plan = planFormStep({
    fields: [FIELD({ kind: "select", question: "Languages Known:", required: true, multiple: true, options: languages })],
    buttons: [],
  }, [{ question_contains: "languages known", answer: "English, French and Arabic" }]);
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.actions[0].action, "select");
  assert.deepEqual(plan.actions[0].options.map((option) => option.label).sort(), ["Arabic", "English", "French"]);
  // a plain select still takes one option
  const single = planFormStep({
    fields: [FIELD({ kind: "select", question: "Languages Known:", required: true, options: languages })],
    buttons: [],
  }, [{ question_contains: "languages known", answer: "French" }]);
  assert.equal(single.actions[0].options, undefined);
  assert.equal(single.actions[0].option.label, "French");
});

test("a consent checkbox is found by the text beside it, not by its value", () => {
  const plan = planFormStep({
    fields: [FIELD({ kind: "checkbox", question: "terms_and_condition", required: false, name: "terms_and_condition", options: [{ label: "I agree to the terms and conditions & privacy policy", value: "checked", selected: false, selector: "[data-mcp-target=\"cb\"]" }] })],
    buttons: [],
  }, [{ question_contains: "terms and conditions", answer: "yes" }]);
  assert.equal(plan.actions[0].action, "click");
  assert.equal(plan.actions[0].option.selector, "[data-mcp-target=\"cb\"]");
});

test("careers-page.com style entry buttons are forward actions", () => {
  assert.equal(forwardButton([{ text: "Company Website", disabled: false }, { text: "Apply for Position", disabled: false }])?.text, "Apply for Position");
  assert.equal(forwardButton([{ text: "Apply for this role", disabled: false }])?.text, "Apply for this role");
  assert.equal(forwardButton([{ text: "Share", disabled: false }]), null);
});

test("Workday start box advances through the resume path", () => {
  const button = forwardButton([
    { text: "Apply With LinkedIn", disabled: false },
    { text: "Autofill with Resume", disabled: false },
    { text: "Apply Manually", disabled: false },
  ]);
  assert.equal(button.text, "Autofill with Resume");
});

test("recruiter wizards: Apply with CV starts, guest beats Next, LinkedIn is never chosen", () => {
  const start = forwardButton([
    { text: "Apply With LinkedIn", selector: "#li", disabled: false },
    { text: "Apply with CV", selector: "#cv", disabled: false },
  ]);
  assert.equal(start.selector, "#cv");
  const loginPrompt = forwardButton([
    { text: "Next", selector: "#next", disabled: false },
    { text: "continue as a guest", selector: "#guest", disabled: false },
  ]);
  assert.equal(loginPrompt.selector, "#guest");
  assert.equal(forwardButton([{ text: "Apply With LinkedIn", selector: "#li", disabled: false }]), null);
});

test("answers fall back to the field name when the site repeats a section heading", () => {
  const snapshot = {
    url: "https://kaoun.freshteam.com/jobs/x",
    title: "Careers",
    heading: "Software Developer",
    body_text: "Submit Your Application",
    buttons: [{ text: "Submit Application", selector: "#s", disabled: false }],
    captcha: false,
    fields: [
      FIELD({ index: 0, name: "applicant[lead_attributes[first_name]]", question: "Submit Your Application" }),
      FIELD({ index: 1, name: "applicant[lead_attributes[last_name]]", question: "Submit Your Application" }),
      FIELD({ index: 2, name: "applicant[lead_attributes[middle_name]]", question: "Submit Your Application" }),
    ],
  };
  const plan = planFormStep(snapshot, [
    { question_contains: "first_name", answer: "Ahmed" },
    { question_contains: "last_name", answer: "BEN SALAH" },
  ]);
  assert.equal(plan.missing.length, 0);
  const filled = plan.actions.filter((action) => action.action === "fill").map((action) => action.value);
  assert.deepEqual(filled, ["Ahmed", "BEN SALAH"]);
});

test("answers fall back to the placeholder", () => {
  const snapshot = {
    url: "https://example.com/apply",
    title: "Apply",
    heading: "Application",
    body_text: "",
    buttons: [],
    captcha: false,
    fields: [FIELD({ index: 0, question: "Application", placeholder: "Email*" })],
  };
  const plan = planFormStep(snapshot, [{ question_contains: "email", answer: "candidate@example.com" }]);
  assert.equal(plan.actions[0].action, "fill");
  assert.equal(plan.actions[0].value, "candidate@example.com");
});

test("an ATS password page is reported as an account wall", () => {
  const wall = detectAccountWall({
    url: "https://dxctechnology.wd1.myworkdayjobs.com/en-US/DXCJobs/login",
    title: "Sign In",
    heading: "Sign In",
    body_text: "Sign in or create an account to continue",
    fields: [FIELD({ kind: "text", name: "password", question: "Password" })],
    buttons: [{ text: "Sign In", disabled: false }],
  });
  assert.equal(wall.wall, true);
  assert.match(String(wall.host), /myworkdayjobs\.com/);
});

test("a real application form is not mistaken for an account wall", () => {
  const wall = detectAccountWall({
    url: "https://boards.greenhouse.io/acme/jobs/1",
    title: "Apply",
    heading: "Apply for this job",
    body_text: "Sign in to autofill your application. First name Last name Email Resume",
    fields: [FIELD(), FIELD(), FIELD(), FIELD(), FIELD({ kind: "file" })],
    buttons: [{ text: "Submit Application", disabled: false }],
  });
  assert.equal(wall.wall, false);
});

test("a Workday job page with a header Sign In is not an account wall", () => {
  const wall = detectAccountWall({
    url: "https://dxctechnology.wd1.myworkdayjobs.com/en-US/DXCJobs/job/Platform-Engineer-_51589020",
    title: "Platform Engineer - Logo shared by marketing",
    heading: null,
    body_text: "Sign In Search for Jobs Platform Engineer Apply locations TUN - ARIANA",
    fields: [],
    buttons: [
      { text: "Sign In", disabled: false },
      { text: "Apply", disabled: false },
    ],
  });
  assert.equal(wall.wall, false);
});

function driverFor(snapshot) {
  return {
    clicks: [],
    goto: async () => snapshot.url,
    snapshot: async () => snapshot,
    fill: async () => undefined,
    select: async () => undefined,
    click: async (selector) => {
      throw new Error(`driver must not click ${selector} while a captcha is up`);
    },
    upload: async () => undefined,
    wait: async () => undefined,
  };
}

test("a captcha hands off before the submit click", async () => {
  const driver = driverFor({
    url: "https://kaoun.freshteam.com/jobs/x",
    title: "Flouci Jobs",
    heading: "Software Developer",
    body_text: "First Name Last Name Email Submit Your Application",
    fields: [FIELD({ name: "first_name", value: "Ahmed" })],
    buttons: [{ text: "Submit Application", selector: "#submit", disabled: false }],
    captcha: true,
  });
  const result = await runManualApply(driver, { url: "https://kaoun.freshteam.com/jobs/x", answers: [], dryRun: false });
  assert.equal(result.status, "needs_captcha");
});

test("a landing page that hides its whole form behind Apply is revealed, not mistaken for the submit step", async () => {
  // Recruitee: "Job details | Apply" tabs. The form (file inputs included) exists but is display:none.
  const landing = {
    url: "https://tether.recruitee.com/o/fullstack-engineer",
    title: "Job",
    heading: "Fullstack Engineer",
    body_text: "Job description Apply Share job",
    fields: [FIELD({ kind: "file", name: "candidate.cv", question: "CV or resume", visible: false })],
    buttons: [{ text: "Apply", selector: "#apply", disabled: false }],
    captcha: false,
  };
  const form = {
    ...landing,
    fields: [
      FIELD({ name: "candidate.name", question: "Full name", required: true, visible: true, value: "" }),
      FIELD({ kind: "file", name: "candidate.cv", question: "CV or resume", visible: true }),
    ],
    buttons: [{ text: "Submit application", selector: "#submit", disabled: false }],
  };
  let current = landing;
  const clicks = [];
  const driver = {
    ...driverFor(landing),
    snapshot: async () => current,
    click: async (selector) => {
      clicks.push(selector);
      if (selector === "#apply") current = form;
      else throw new Error("a dry run must never click submit");
    },
  };
  const result = await runManualApply(driver, {
    url: landing.url,
    answers: [{ question_contains: "full name", answer: "Ahmed Ben Salah" }],
    resumePath: "C:/cv.pdf",
    dryRun: true,
  });
  assert.deepEqual(clicks, ["#apply"], "Apply was clicked once to reveal the form and the submit was left alone");
  assert.equal(result.status, "dry_run");
  assert.equal(result.final_url, landing.url);
});

test("a form whose last button is just Send stops there in a dry run", async () => {
  const snapshot = {
    url: "https://tether.recruitee.com/o/x/c/new",
    title: "Apply",
    heading: "Application",
    body_text: "Application Full name Send",
    fields: [FIELD({ name: "candidate.name", question: "Full name", required: true, visible: true })],
    buttons: [
      { text: "Job details", selector: "#tab", disabled: false },
      { text: "Send", selector: "#send", disabled: false },
    ],
    captcha: false,
  };
  const driver = { ...driverFor(snapshot), click: async (selector) => { throw new Error(`dry run clicked ${selector}`); } };
  const result = await runManualApply(driver, { url: snapshot.url, answers: [{ question_contains: "full name", answer: "A B" }], dryRun: true });
  assert.equal(result.status, "dry_run");
});

test("a Submit Application LINK (JazzHR) is the submit: a dry run never clicks it", async () => {
  const snapshot = {
    url: "https://northbay.applytojob.com/apply/x/Full-Stack-Engineer",
    title: "Apply",
    heading: "Full Stack Engineer",
    body_text: "First Name Last Name Email",
    fields: [FIELD({ name: "firstname", question: "First Name", required: false, visible: true, value: "Ahmed" })],
    // the snapshot tags href="#..." anchors as reveal links
    buttons: [{ text: "SUBMIT APPLICATION", selector: "#submit", disabled: false, reveal: true }],
    captcha: true,
  };
  const driver = { ...driverFor(snapshot), click: async (selector) => { throw new Error(`dry run clicked ${selector}`); } };
  const result = await runManualApply(driver, { url: snapshot.url, answers: [], dryRun: true });
  assert.equal(result.status, "dry_run");
});

test("a required marker in the label makes the field required, and its question text stays clean", () => {
  // the snapshot keeps the trailing * so required can be read; planFormStep reports missing answers by question
  const plan = planFormStep({ fields: [FIELD({ name: "x", question: "Years of Node.js", required: true })], buttons: [] }, []);
  assert.equal(plan.missing.length, 1);
  assert.equal(plan.missing[0].question, "Years of Node.js");
});

test("every snapshot clears the tags of the previous one", async () => {
  const { FORM_SNAPSHOT_SCRIPT } = await import("../lib/form.js");
  const clear = FORM_SNAPSHOT_SCRIPT.indexOf("removeAttribute('data-mcp-target')");
  const firstTag = FORM_SNAPSHOT_SCRIPT.indexOf("el.setAttribute('data-mcp-target'");
  assert.ok(clear > 0 && clear < firstTag, "old data-mcp-target attributes are removed before new ones are set");
});

test("hidden file inputs alone are not a fillable form; a visible one is", () => {
  const hidden = { fields: [FIELD({ kind: "file", visible: false })] };
  const shown = { fields: [FIELD({ kind: "file", visible: true })] };
  const legacy = { fields: [FIELD({ kind: "file" })] }; // snapshots from before the flag existed
  assert.equal(fillableFields(hidden).length, 0);
  assert.equal(fillableFields(shown).length, 1);
  assert.equal(fillableFields(legacy).length, 1);
  // no upload into a hidden input while an Apply control still folds the form away
  const plan = planFormStep({ ...hidden, buttons: [{ text: "Apply", disabled: false }] }, [], { resumePath: "C:/cv.pdf" });
  assert.equal(plan.actions[0].action, "skip");
});

test("an account wall stops the run before filling", async () => {
  const driver = driverFor({
    url: "https://dxctechnology.wd1.myworkdayjobs.com/en-US/DXCJobs/login",
    title: "Sign In",
    heading: "Sign In",
    body_text: "Sign in or create an account",
    fields: [FIELD({ name: "password", question: "Password" })],
    buttons: [{ text: "Sign In", selector: "#signin", disabled: false }],
    captcha: false,
  });
  const result = await runManualApply(driver, { url: "https://x", answers: [], dryRun: false });
  assert.equal(result.status, "needs_account");
  assert.match(String(result.sign_in_url), /myworkdayjobs/);
});
