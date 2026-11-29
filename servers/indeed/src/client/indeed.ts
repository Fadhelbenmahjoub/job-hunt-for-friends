import { findReceiptsForJob, hashFile } from "job-application-core";
import { CV_FILE, PATHS, RECEIPT_DIR, SITE, TRACKER_FILE } from "../config.js";
import { AppError } from "../util/errors.js";
import {
  click,
  ensureIndeed,
  evaluate,
  fill,
  goto,
  pageHtml,
  pageText,
  settle,
  wait,
  waitFor,
} from "./browser.js";
import {
  parseJobPage,
  parseMyJobsPage,
  parsePayPage,
  parsePreferencesText,
  parseSavedJobsPage,
  parseSearchPage,
} from "../domain/parse.js";

export async function getSiteInfo(): Promise<{ site: string; logged_in: boolean; page: string }> {
  const result = await ensureIndeed(PATHS.profile);
  const text = await pageText(3000);
  return {
    site: SITE.origin,
    logged_in: !/sign in|log in/i.test(text.text) || /onboarding|profile|my jobs/i.test(text.text),
    page: result.title,
  };
}

/** The Preferences tab renders late: wait for its headings instead of a fixed delay. */
async function readPreferencesText(): Promise<{ text: string; url: string; title: string }> {
  const result = await ensureIndeed(PATHS.preferences);
  await wait(2000);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const text = await pageText(20_000);
    // The tab fills in stages: job titles first, availability last. Require every
    // heading so a half-painted list is not parsed as "no commute, no job types".
    if (/Job titles/i.test(text.text) && /Commute/i.test(text.text) && /Availability/i.test(text.text)) {
      return { text: text.text, url: result.url, title: result.title };
    }
    await wait(600);
  }
  const last = await pageText(20_000);
  return { text: last.text, url: result.url, title: result.title };
}

export async function getPayPreference(): Promise<
  ReturnType<typeof parsePreferencesText> & { url: string; title: string }
> {
  // After onboarding, /onboarding/pay reopens the wizard at 8 % and shows an empty
  // field; the saved answer lives in the profile's Preferences tab.
  const preferences = await readPreferencesText();
  return { ...parsePreferencesText(preferences.text), url: preferences.url, title: preferences.title };
}

export async function setPayPreference(minimumPay: string): Promise<{ ok: boolean; url: string; title: string }> {
  await ensureIndeed(PATHS.pay);
  await fill("input[type=text]", minimumPay);
  // Only the visible one: has-text('Continue') alone also matches a hidden "Continue with this resume" button
  // that comes first in the page.
  await click("button:visible:has-text('Continue')");
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const page = await pageText(3000);
  return { ok: true, url: page.url, title: page.title };
}

export async function searchJobs(query: string, location?: string, limit: number = 20): Promise<{
  total: number | null;
  count: number;
  jobs: ReturnType<typeof parseSearchPage>["jobs"];
}> {
  const url = new URL("/jobs", SITE.origin);
  url.searchParams.set("q", query);
  // Indeed has no Tunisia site (tn.indeed.com does not resolve), and a non-US
  // location does not narrow the inventory: l=Tunis, Tunisia returns US jobs
  // (verified 2026-11-19). "remote" is the one filter that yields roles he can
  // actually take, and it needs the job-type attribute as well as l=Remote.
  const remote = location ? /^remote$/i.test(location.trim()) : false;
  if (location) url.searchParams.set("l", remote ? "Remote" : location);
  if (remote) url.searchParams.set("sc", "0kf:attr(DSQF7);");
  await ensureIndeed(url.pathname + url.search);
  await settle();
  await wait(500);
  await waitFor(".job_seen_beacon", 15_000).catch(() => {});
  const html = await pageHtml(2_500_000);
  const parsed = parseSearchPage(html.html, html.url);
  return { total: parsed.total, count: Math.min(limit, parsed.jobs.length), jobs: parsed.jobs.slice(0, limit) };
}

export async function getJob(keyOrUrl: string): Promise<ReturnType<typeof parseJobPage>> {
  const key = /^[a-z0-9]+$/i.test(keyOrUrl)
    ? keyOrUrl
    : new URL(keyOrUrl).searchParams.get("jk") ?? keyOrUrl;
  await ensureIndeed(`${PATHS.job}?jk=${encodeURIComponent(key)}`);
  await settle();
  await wait(700);
  const html = await pageHtml(2_500_000);
  return parseJobPage(html.html, html.url);
}

export async function listApplications(): Promise<ReturnType<typeof parseMyJobsPage>> {
  await goto(`${SITE.myJobsOrigin}${PATHS.applied}`);
  await settle();
  await wait(1200);
  const html = await pageHtml(1_500_000);
  return parseMyJobsPage(html.html, html.url);
}

/**
 * Authoritative post-submit check: does the job appear in My Jobs → Applied?
 * Used when the confirmation page wording changes.
 */
export async function verifyAppliedOnMyJobs(key: string): Promise<{
  applied: boolean;
  entry: ReturnType<typeof parseMyJobsPage>[number] | null;
}> {
  const entries = await listApplications();
  const entry = entries.find((item) => item.key === key) ?? null;
  return { applied: Boolean(entry), entry };
}

export async function getProfile(): Promise<{
  url: string;
  title: string;
  text: string;
  preferences: ReturnType<typeof parsePreferencesText> & { url: string; title: string };
}> {
  const profile = await ensureIndeed(PATHS.profile);
  await settle();
  await wait(500);
  const resume = await pageText(10_000);
  const preferences = await readPreferencesText();
  return {
    url: profile.url,
    title: profile.title,
    text: resume.text,
    preferences: {
      ...parsePreferencesText(preferences.text),
      url: preferences.url,
      title: preferences.title,
    },
  };
}

/**
 * Read the smart-apply button URL and applied state from the job page's
 * `_initialData` payload. This is the only reliable way to distinguish
 * "Apply with Indeed" from "Apply on company site" without clicking.
 */
export async function readApplyTarget(key: string): Promise<{
  apply_url: string | null;
  applied: boolean;
  external: boolean;
  title: string;
}> {
  await ensureIndeed(`${PATHS.job}?jk=${encodeURIComponent(key)}`);
  await settle();
  await wait(600);
  return evaluate<{ apply_url: string | null; applied: boolean; external: boolean; title: string }>(`(() => {
    const find = (node, name, depth) => {
      if (!node || typeof node !== 'object' || depth > 8) return null;
      if (node[name]) return node[name];
      for (const key of Object.keys(node)) {
        const found = find(node[key], name, depth + 1);
        if (found) return found;
      }
      return null;
    };
    const container = find(window._initialData || {}, 'indeedApplyButtonContainer', 0);
    const text = document.body ? String(document.body.innerText || '') : '';
    const applied = /you(?:'ve| have) already applied|application submitted/i.test(text) ||
      Array.from(document.querySelectorAll('button, a')).some((el) => /^applied$/i.test((el.innerText || '').trim()));
    return {
      apply_url: container && container.indeedApplyUrl ? String(container.indeedApplyUrl) : null,
      applied,
      external: /apply on company site/i.test(text) && !(container && container.indeedApplyUrl),
      title: document.title
    };
  })()`);
}

export async function saveJob(key: string): Promise<{
  ok: boolean;
  key: string;
  already_saved: boolean;
  clicked: boolean;
  url: string;
}> {
  await ensureIndeed(`${PATHS.job}?jk=${encodeURIComponent(key)}`);
  await settle();
  await wait(800);
  const state = await evaluate<{ found: boolean; clicked: boolean; url: string }>(`(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const save = buttons.find((button) => {
      const label = String(button.getAttribute('aria-label') || '');
      const text = String(button.innerText || '').trim();
      return /save job/i.test(label) || /^save( job)?$/i.test(text);
    });
    if (!save) return { found: false, clicked: false, url: location.href };
    const label = String(save.getAttribute('aria-label') || '');
    const saved = save.getAttribute('aria-pressed') === 'true' || /unsave|saved/i.test(label);
    if (saved) return { found: true, clicked: false, url: location.href };
    save.click();
    return { found: true, clicked: true, url: location.href };
  })()`);
  if (!state.found) {
    throw new AppError("UNSUPPORTED", "Indeed did not render a Save job button for this job.", { key });
  }
  return { ok: true, key, already_saved: !state.clicked, clicked: state.clicked, url: state.url };
}

export async function listSavedJobs(): Promise<ReturnType<typeof parseSavedJobsPage>> {
  await goto(`${SITE.myJobsOrigin}${PATHS.saved}`);
  await settle();
  await wait(1200);
  const html = await pageHtml(1_500_000);
  return parseSavedJobsPage(html.html, html.url);
}

export async function getApplicationStatus(key: string): Promise<{
  key: string;
  job: ReturnType<typeof parseJobPage>;
  applied_in_ui: boolean;
  receipts: Array<{ file: string; written_at: string | null; status: string | null }>;
}> {
  const job = await getJob(key);
  const text = await pageText(6000);
  const appliedInUi =
    /you(?:'ve| have) already applied|application submitted/i.test(text.text) ||
    /^applied$/im.test(text.text);
  return {
    key,
    job,
    applied_in_ui: appliedInUi,
    receipts: findReceiptsForJob({ dir: RECEIPT_DIR, portal: "indeed", jobKey: key }).map((receipt) => ({
      file: receipt._file,
      written_at: receipt.written_at ?? null,
      status: receipt.application?.status ?? null,
    })),
  };
}

export async function getApplyInfo(key: string): Promise<{
  key: string;
  title: string;
  company: string | null;
  location: string | null;
  easy_apply: boolean;
  apply_url: string | null;
  external: boolean;
  applied: boolean;
  resume: { path: string; sha256: string | null };
}> {
  const job = await getJob(key);
  const target = await readApplyTarget(key);
  return {
    key,
    title: job.title,
    company: job.company,
    location: job.location,
    easy_apply: Boolean(target.apply_url),
    apply_url: target.apply_url,
    external: target.external,
    applied: target.applied,
    resume: { path: CV_FILE, sha256: hashFile(CV_FILE) },
  };
}

export async function getApiInfo() {
  return {
    ok: true,
    site: SITE.origin,
    browser: "http://127.0.0.1:7788",
    routes: {
      pay: PATHS.pay,
      search: `${PATHS.search}?q={query}&l={location}`,
      job: `${PATHS.job}?jk={key}`,
      applications: PATHS.applications,
      applied: PATHS.applied,
      saved: PATHS.saved,
      profile: PATHS.profile,
    },
    notes: [
      "Indeed is Cloudflare/auth protected; the MCP drives the verified controlled browser.",
      "Search and job detail are read-only.",
      "apply_job drives Indeed smart apply, fills required questions from `answers`, and stops on unanswered required questions.",
      "Employer-site applications are never automated; apply_job reports them as external.",
    ],
    receipts: RECEIPT_DIR,
    tracker: TRACKER_FILE,
  };
}
