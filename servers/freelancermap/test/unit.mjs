// Offline unit tests: parsers and URL building against synthetic pages.
import assert from "node:assert/strict";
import { extractComponents, parseAccount, parseConversations, parseProfileSummary, parseProject, parseSearch } from "../dist/domain/parse.js";
import { buildSearchUrl, projectSlug } from "../dist/client/freelancermap.js";

const component = (name, props) =>
  `<script type="application/json" class="js-react-on-rails-component" data-component-name="${name}" data-dom-id="x">${JSON.stringify(props)}</script>`;

const user = {
  id: 7,
  firstName: "Test",
  lastName: "User",
  city: "Sousse",
  country: { nameEn: "Tunisia" },
  accountType: "FREELANCER",
  membership: 1,
  metaBag: { remainingApplications: 4, countMonthApplications: 6, maxApplications: 10 },
};

// account
assert.equal(parseAccount(null).logged_in, false);
const account = parseAccount(user);
assert.equal(account.membership, "Basic");
assert.deepEqual(account.applications, { remaining: 4, used_this_month: 6, monthly_limit: 10 });

// search page
const searchHtml =
  "<html>" +
  component("Header", { links: {} }) +
  component("ProjectSearch", {
    currentPage: 2,
    app: { user },
    initialResults: [
      {
        id: "11",
        slug: "react-dev",
        title: " React Developer ",
        company: "ACME",
        city: "Berlin",
        country: { nameEn: "Germany" },
        projectContractType: { type: "contracting", remoteInPercent: 100 },
        beginningMonth: "3",
        beginningYear: "2027",
        description: "<p>Build <b>things</b></p>",
        endcustomer: true,
        links: { project: "/project/react-dev" },
        created: "2026-11-14T06:32:23+01:00",
      },
    ],
    initialState: {
      result: { count: 45 },
      meta: { appliedInfo: { 11: { hasApplied: true } }, projectMemolistInfo: { 11: { isOnMemoList: false } } },
    },
  }) +
  "</html>";
assert.deepEqual(Object.keys(extractComponents(searchHtml)), ["Header", "ProjectSearch"]);
const search = parseSearch(searchHtml);
assert.equal(search.total, 45);
assert.equal(search.page, 2);
const card = search.cards[0];
assert.equal(card.id, 11);
assert.equal(card.title, "React Developer");
assert.equal(card.url, "https://www.freelancermap.com/project/react-dev");
assert.equal(card.start, "2027-03");
assert.equal(card.remote_percent, 100);
assert.equal(card.applied, true);
assert.equal(card.excerpt, "Build things");
assert.throws(() => parseSearch("<html></html>"), (error) => error.code === "PARSE_FAILED");

// project page: can_apply reasons
const show = (overrides = {}, meta = {}, me = user) =>
  component("ProjectShow", {
    project: {
      id: 11,
      slug: "react-dev",
      title: "React Developer",
      company: "ACME",
      active: true,
      displayDescription: "Line one<br>Line two",
      skills: { enabled: [{ localizedName: "React" }, { nameEn: "Node.js" }] },
      contractType: { contractType: "contracting", remoteInPercent: 50 },
      customForm: [],
      ...overrides,
    },
    meta: { appliedInfo: { hasApplied: false }, ...meta },
    loggedInUser: me,
    profiles: [{ id: 5, title: "Engineer", active: true }],
  });
let detail = parseProject(show());
assert.equal(detail.project.can_apply, true);
assert.deepEqual(detail.project.skills, ["React", "Node.js"]);
assert.match(detail.project.description, /Line one\s+Line two/);
assert.equal(detail.profiles[0].id, 5);
assert.equal(parseProject(show({}, { appliedInfo: { hasApplied: true } })).project.cannot_apply_reason, "Already applied.");
assert.equal(parseProject(show({ isArchived: true })).project.cannot_apply_reason, "Project is closed or archived.");
assert.equal(parseProject(show({ applicationsPaused: true })).project.can_apply, false);
assert.match(
  parseProject(show({}, {}, { ...user, metaBag: { remainingApplications: 0 } })).project.cannot_apply_reason,
  /quota/,
);
assert.equal(parseProject(show({}, {}, null)).project.cannot_apply_reason, "Not signed in.");

// profile summary: the site stores the rates in cents, not in hourlyRate/dailyRate
const profileSummary = parseProfileSummary({
  id: 354691,
  profileUrl: "/profile/ahmed-ben-salah",
  title: "Full-Stack Software Engineer",
  active: true,
  availability: 3,
  skillsCount: 27,
  completionInPercent: 95,
  aboutMe: "<div class=\"ql-editor\"><div>Full-Stack Engineer</div><div>3 years</div></div>",
  paymentInformation: {
    currencyCode: "EUR",
    comment: "Negotiable, excl. VAT",
    hourlyRateInCents: 4000,
    dailyRateInCents: 32000,
  },
});
assert.equal(profileSummary.hourly_rate, 40);
assert.equal(profileSummary.daily_rate, 320);
assert.equal(profileSummary.rate_currency, "EUR");
assert.equal(profileSummary.skills_count, 27);
assert.equal(profileSummary.completion, 95);
assert.match(String(profileSummary.about_me), /Full-Stack Engineer\s+3 years/);
assert.equal(profileSummary.edit_url, "https://www.freelancermap.com/profile/354691/form");
assert.equal(parseProfileSummary({ id: 1 }).hourly_rate, null);
assert.equal(parseProfileSummary(null), null);

// partner (jobg8) application forms: readable questions, not the raw payload
const partner = parseProject(
  show({
    importer: 57,
    customForm: [
      { fieldName: "f11", fieldType: "TEXTBOX", options: { required: true, label: "Email Address", data: "a@b.test" } },
      {
        fieldName: "f10012",
        fieldType: "COMBOBOX",
        options: {
          required: true,
          label: "What qualifies you to work in the UK?",
          choices: { "UK/EU Citizen": 10251, "Sponsorship required": 10253 },
          data: null,
        },
      },
    ],
  }),
);
assert.equal(partner.project.imported_from, 57);
assert.equal(partner.project.custom_form.length, 2);
assert.equal(partner.project.custom_form[0].answer, "a@b.test");
assert.equal(partner.project.custom_form[1].required, true);
assert.equal(partner.project.custom_form[1].type, "combobox");
assert.deepEqual(
  partner.project.custom_form[1].choices,
  [
    { label: "UK/EU Citizen", value: 10251 },
    { label: "Sponsorship required", value: 10253 },
  ],
);

// conversations
const conversations = parseConversations(
  {
    items: [
      {
        id: 9,
        title: "Re: React",
        hasRead: false,
        replied: true,
        conversationType: "application",
        contact: { contactInformation: { fullName: "Jane Roe", company: "ACME", email: "j@acme.test" } },
        sortDate: { dateTime: "2026-11-15T09:00:00+01:00" },
        items: [
          { participantSide: "sender", content: "Hello<br>there", created: { dateTime: "2026-11-15T09:00:00+01:00" } },
          { participantSide: "recipient", content: "Hi", attachments: [{}] },
        ],
      },
    ],
  },
  true,
);
assert.equal(conversations[0].unread, true);
assert.equal(conversations[0].with.email, "j@acme.test");
assert.equal(conversations[0].messages[0].from, "them");
assert.equal(conversations[0].messages[1].from, "me");
assert.equal(conversations[0].messages[1].attachments, 1);
assert.equal(parseConversations({ items: [{ id: 1, items: [{}] }] }, false)[0].messages.length, 0);

// URL building
const url = buildSearchUrl({ query: " react ", remote: "remote", contract_type: "contracting", country_ids: [1, 8], page: 3 });
assert.ok(url.startsWith("/projects?"));
const params = new URLSearchParams(url.split("?")[1]);
assert.equal(params.get("query"), "react");
assert.equal(params.get("remoteInPercent[0]"), "100");
assert.equal(params.get("projectContractTypes[0]"), "contracting");
assert.equal(params.get("countries[1]"), "8");
assert.equal(params.get("pagenr"), "3");
assert.equal(new URLSearchParams(buildSearchUrl({}).split("?")[1]).has("pagenr"), false);

// project references
assert.equal(projectSlug("https://www.freelancermap.com/project/react-dev?x=1"), "react-dev");
assert.equal(projectSlug("react-dev"), "react-dev");
assert.throws(() => projectSlug("https://evil.test/x y"), (error) => error.code === "INVALID_INPUT");

console.log("unit tests passed");
