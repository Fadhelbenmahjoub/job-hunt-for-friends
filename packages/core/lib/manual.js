import { AppError, sessionRemediation } from "./errors.js";
import { classifyFormStep, fillableFields, forwardButton, matchOption, planFormStep } from "./form.js";

/**
 * @typedef {Object} ManualApplyDriver
 * @property {(url: string) => Promise<unknown>} goto
 * @property {() => Promise<any>} snapshot
 * @property {(selector: string, value: string) => Promise<unknown>} fill
 * @property {(selector: string, option: {value?: string, label?: string}) => Promise<unknown>} select
 * @property {(selector: string) => Promise<unknown>} click
 * @property {(selector: string, files: string[]) => Promise<unknown>} upload
 * @property {(ms: number) => Promise<unknown>} wait
 * @property {() => Promise<unknown>} [settle]
 */

/**
 * @typedef {Object} ManualApplyOptions
 * @property {string} url Start URL of the employer form.
 * @property {Array<{question_contains: string, answer: string}>} [answers]
 * @property {string} [resumePath]
 * @property {boolean} [dryRun]
 * @property {number} [maxSteps]
 * @property {string} [portal] Used in remediation messages.
 * @property {string} [submitLabel] Extra regex source for the final submit button.
 * @property {(driver: ManualApplyDriver) => Promise<void>} [prepare] Runs once after the first navigation, e.g. to upload a CV.
 */

/**
 * Drive an arbitrary application form. Stops at review when `dryRun` is set,
 * and never guesses a required answer.
 *
 * @param {ManualApplyDriver} driver
 * @param {ManualApplyOptions} options
 * @returns {Promise<{status: "submitted"|"dry_run"|"needs_answers"|"needs_captcha"|"needs_account"|"needs_email_verification"|"already_applied"|"closed", steps: Array<Record<string, unknown>>, missing?: Array<Record<string, unknown>>, preview?: unknown, confirmation_text?: string, final_url?: string, sign_in_url?: string, ats?: string}>}
 */
export async function runManualApply(driver, options) {
  const answers = options.answers ?? [];
  const maxSteps = Math.min(Math.max(1, options.maxSteps ?? 12), 20);
  const steps = [];

  // Never reload a page that already holds this application: a reload throws
  // away every value the human or the driver typed and starts the loop again.
  let snapshot = await driver.snapshot().catch(() => null);
  let samePage = false;
  try {
    const target = new URL(options.url);
    const current = snapshot?.url ? new URL(String(snapshot.url)) : null;
    samePage = Boolean(
      current &&
        current.host === target.host &&
        current.pathname.replace(/\/$/, "") === target.pathname.replace(/\/$/, ""),
    );
  } catch {
    samePage = false;
  }
  const hasValues = (snapshot?.fields ?? []).some((field) => String(field.value ?? "").trim().length > 0);

  if (options.submitOnly) {
    // Stay exactly where the human left the page.
  } else if (options.resume || (samePage && hasValues)) {
    if (driver.settle) await driver.settle();
  } else if (options.isolatedTab && typeof driver.newTab === "function") {
    // One tab per application: another browser tool can never wipe this form.
    await driver.newTab(options.url);
    if (driver.settle) await driver.settle();
    await driver.wait(1200);
  } else {
    await navigate(driver, options.url);
    if (driver.settle) await driver.settle();
    await driver.wait(1200);
  }

  if (options.prepare) await options.prepare(driver);

  snapshot = await driver.snapshot();
  let dismissedConsent = false;
  const fingerprints = new Map();

  // Submit-only: the page is already filled (possibly by the human after a
  // captcha). Click the final button without touching any field.
  if (options.submitOnly) {
    const candidates = (snapshot.buttons ?? []).filter((button) => !button.disabled && !button.reveal);
    const hasFields = (snapshot.fields ?? []).some((field) => field.kind !== "file");
    const submit = candidates.find((button) => {
      const text = String(button.text ?? "").trim();
      // On a listing page "Apply" only opens the form: never treat it as the
      // final submit when there is no field to submit.
      if (/^apply( now)?$/i.test(text) && !hasFields) return false;
      return /^(submit|submit application|apply|apply now|send application|send|envoyer|envoyer ma candidature|postuler|candidater)$/i.test(text);
    });
    if (!submit) {
      throw new AppError("UNSUPPORTED", "No enabled submit button is visible on the current page.", {
        url: snapshot.url,
        buttons: candidates.map((button) => button.text),
      });
    }
    await driver.click(submit.selector);
    await driver.wait(2500);
    const confirmed = await waitForConfirmation(driver);
    if (confirmed) {
      return {
        status: "submitted",
        steps: [{ url: snapshot.url, step: "submit", filled: 0, clicked: 1, uploaded: 0, skipped: 0, errors: [] }],
        confirmation_text: String(confirmed.body_text ?? "").slice(0, 2000),
        final_url: confirmed.url,
      };
    }
    const afterClick = await driver.snapshot();
    if (afterClick.captcha) {
      return { status: "needs_captcha", steps: [], preview: afterClick, final_url: afterClick.url };
    }
    if (emailVerificationNeeded(afterClick)) {
      return {
        status: "needs_email_verification",
        steps: [{ url: snapshot.url, step: "submit", filled: 0, clicked: 1, uploaded: 0, skipped: 0, errors: [] }],
        confirmation_text: String(afterClick.body_text ?? "").replace(/\s+/g, " ").trim().slice(0, 400),
        final_url: afterClick.url,
      };
    }
    if (sameFormState(snapshot, afterClick)) {
      return {
        status: "submit_no_effect",
        steps: [],
        preview: afterClick,
        final_url: afterClick.url,
      };
    }
    if (formClosedAfterSubmit(afterClick)) {
      return {
        status: "submitted",
        steps: [{ url: snapshot.url, step: "submit", filled: 0, clicked: 1, uploaded: 0, skipped: 0, errors: [] }],
        confirmation_text: closedFormConfirmation(afterClick),
        final_url: afterClick.url,
      };
    }
    throw new AppError("APPLICATION_REJECTED", "No submission confirmation appeared after clicking submit.", {
      url: snapshot.url,
    });
  }

  for (let index = 0; index < maxSteps; index += 1) {
    // Cookie/consent overlays (Workday, iCIMS) intercept every click until one
    // of their buttons is pressed. Dismiss once, then continue.
    if (!dismissedConsent) {
      const consent = (snapshot.buttons ?? []).find((button) =>
        /^(accept( all)?( cookies)?|accept cookies|tout accepter|j'accepte|decline|refuser|reject all)$/i.test(
          String(button.text ?? "").trim(),
        ),
      );
      if (consent) {
        dismissedConsent = true;
        await driver.click(consent.selector);
        await driver.wait(800);
        snapshot = await driver.snapshot();
        continue;
      }
    }

    const step = classifyFormStep(snapshot.url, snapshot.body_text);

    const wall = detectAccountWall(snapshot);
    if (wall.wall) {
      return {
        status: "needs_account",
        steps,
        preview: snapshot,
        final_url: snapshot.url,
        sign_in_url: snapshot.url,
        ats: wall.host || null,
      };
    }

    if (step === "challenge") {
      throw new AppError(
        "SESSION_EXPIRED",
        `${sessionRemediation(options.portal ?? "the portal")} A verification challenge is blocking the form.`,
        { url: snapshot.url },
      );
    }
    if (step === "closed") {
      throw new AppError("JOB_CLOSED", "The application page says this job is closed.", { url: snapshot.url });
    }
    if (step === "already_applied") {
      return { status: "already_applied", steps, final_url: snapshot.url };
    }
    if (step === "submitted") {
      return {
        status: "submitted",
        steps,
        confirmation_text: String(snapshot.body_text ?? "").slice(0, 2000),
        final_url: snapshot.url,
      };
    }

    const plan = planFormStep(snapshot, answers, { resumePath: options.resumePath, photoPath: options.photoPath });
    if (plan.missing.length > 0) {
      return {
        status: "needs_answers",
        steps,
        missing: plan.missing,
        preview: snapshot,
        final_url: snapshot.url,
      };
    }

    let filled = 0;
    let clicked = 0;
    let uploaded = 0;
    let skipped = 0;
    for (const action of plan.actions) {
      if (action.action === "skip" || action.action === "needs_answer") {
        skipped += 1;
        continue;
      }
      if (action.action === "fill") {
        if (!action.value) {
          skipped += 1;
          continue;
        }
        if (action.field.kind === "file") {
          await driver.upload(action.field.selector, [action.value]);
          uploaded += 1;
        } else {
          await driver.fill(action.field.selector, action.value);
          filled += 1;
        }
        continue;
      }
      if (action.action === "select") {
        const option = action.option ?? matchOption(action.value ?? "", action.field.options);
        if (!option) {
          skipped += 1;
          continue;
        }
        const pick = (candidate) => (candidate.value ? { value: candidate.value } : { label: candidate.label });
        if (action.options && action.options.length > 1) {
          await driver.select(action.field.selector, { options: action.options.map(pick) });
        } else {
          await driver.select(action.field.selector, pick(option));
        }
        clicked += 1;
        continue;
      }
      if (action.action === "click") {
        const target = action.option ?? matchOption(action.value ?? "", action.field.options);
        if (!target) {
          skipped += 1;
          continue;
        }
        await driver.click(target.selector);
        clicked += 1;
      }
    }

    await driver.wait(900);
    const afterFill = await driver.snapshot();
    steps.push({
      url: afterFill.url,
      step,
      filled,
      clicked,
      uploaded,
      skipped,
      errors: [],
    });

    // No-progress guard: the same page with the same values and the same
    // buttons three times means the driver is stuck; stop instead of looping.
    const fingerprint = [
      afterFill.url,
      (afterFill.fields ?? []).map((field) => `${field.name ?? field.id ?? ""}=${field.value ?? ""}`).join("&"),
      (afterFill.buttons ?? []).map((button) => button.text).join("|"),
    ].join("#");
    const repeats = (fingerprints.get(fingerprint) ?? 0) + 1;
    fingerprints.set(fingerprint, repeats);
    if (repeats >= 3) {
      throw new AppError("UNSUPPORTED", "The form did not change after three attempts; stopped instead of looping.", {
        url: afterFill.url,
        filled,
        skipped,
      });
    }

    // A final button labelled "Postuler"/"Envoyer" is a submit, not a step
    // forward: never click it in a dry run, and treat it as the review page.
    const nextButton = forwardButton(afterFill.buttons);
    const usable = (afterFill.buttons ?? []).filter((button) => !button.disabled);
    // A hash-link "Apply Now" only reveals the form; it never submits. But a link that says "Submit
    // Application" / "Send" IS the submit, even when the page makes it an <a href="#"> (JazzHR does): it must
    // never be treated as a harmless step forward, or a dry run would send a filled form.
    const SUBMIT_WORD = /^(submit( your)? application|submit|send application|send|envoyer( ma candidature)?)$/i;
    const submitCandidate = usable.find((button) => {
      const text = String(button.text ?? "").trim();
      if (SUBMIT_WORD.test(text)) return true;
      return (
        !button.reveal &&
        /^(je postule|postuler|candidater|apply|apply now)$/i.test(text)
      );
    });
    // On a job landing page "Apply" opens the form; with no fillable field on
    // screen it is navigation, not submission.
    const submitLike = Boolean(
      submitCandidate &&
        (fillableFields(afterFill).length > 0 || /submit|send|envoyer|postuler|candidater/i.test(String(submitCandidate.text ?? ""))),
    );

    if (step === "review" || submitLike) {
      if (options.dryRun) {
        return {
          status: "dry_run",
          steps,
          preview: afterFill,
          final_url: afterFill.url,
        };
      }
      // A captcha must be solved by the human: return the hand-off with the
      // form untouched instead of clicking and inventing a rejection.
      if (afterFill.captcha) {
        return {
          status: "needs_captcha",
          steps,
          preview: afterFill,
          final_url: afterFill.url,
        };
      }
      const submit = submitLike ? submitCandidate : await waitForSubmit(driver, options.submitLabel);
      if (!submit) {
        throw new AppError("UNSUPPORTED", "The review page has no enabled submit button.", {
          url: afterFill.url,
          buttons: (afterFill.buttons ?? []).map((button) => button.text),
        });
      }
      await driver.click(submit.selector);
      await driver.wait(2500);
      const confirmed = await waitForConfirmation(driver);
      if (confirmed) {
        return {
          status: "submitted",
          steps,
          confirmation_text: String(confirmed.body_text ?? "").slice(0, 2000),
          final_url: confirmed.url,
        };
      }
      const afterClick = await driver.snapshot();
      if (
        afterClick.captcha ||
        /are you a robot|please (?:tick|check) the box|verif(?:y|iez) (?:that )?you are (?:a )?human|captcha/i.test(
          String(afterClick.body_text ?? ""),
        )
      ) {
        return {
          status: "needs_captcha",
          steps,
          preview: afterClick,
          final_url: afterClick.url,
        };
      }
      const clickedAnything = steps.some((entry) => Number(entry.clicked ?? 0) > 0);
      if (emailVerificationNeeded(afterClick)) {
        return {
          status: "needs_email_verification",
          steps,
          confirmation_text: String(afterClick.body_text ?? "").replace(/\s+/g, " ").trim().slice(0, 400),
          final_url: afterClick.url,
        };
      }
      if (clickedAnything && sameFormState(afterFill, afterClick)) {
        return { status: "submit_no_effect", steps, preview: afterClick, final_url: afterClick.url };
      }
      if (clickedAnything && formClosedAfterSubmit(afterClick)) {
        return {
          status: "submitted",
          steps,
          confirmation_text: closedFormConfirmation(afterClick),
          final_url: afterClick.url,
        };
      }
      throw new AppError("APPLICATION_REJECTED", "No submission confirmation appeared after clicking submit.", {
        url: afterFill.url,
      });
    }
    const button = nextButton;
    if (!button) {
      throw new AppError("UNSUPPORTED", "No forward button was found on the application form.", {
        url: afterFill.url,
        buttons: (afterFill.buttons ?? []).map((item) => item.text),
      });
    }
    await driver.click(button.selector);
    await driver.wait(1800);
    snapshot = await driver.snapshot();
  }

  throw new AppError("UNSUPPORTED", `The form did not finish within ${maxSteps} steps.`, {
    url: snapshot.url,
  });
}

/**
 * Navigate with two attempts: flaky TLS/network resets on ATS hosts are common
 * and must not cost a filled form.
 *
 * @param {ManualApplyDriver} driver
 * @param {string} url
 */
async function navigate(driver, url) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await driver.goto(url);
      return;
    } catch (error) {
      lastError = error;
      await driver.wait(600 * (attempt + 1));
    }
  }
  throw lastError;
}

/**
 * Did the page change at all after the click? Identical fields, values and
 * buttons mean the click was swallowed (captcha, expired session, missing
 * gesture) — the application was NOT sent.
 *
 * @param {any} before
 * @param {any} after
 */
export function sameFormState(before, after) {
  const signature = (snapshot) => {
    // Buttons are ignored: a toast or a re-render often adds/removes one
    // without any of the typed data changing.
    return (snapshot?.fields ?? [])
      .map((field) => `${field.name ?? field.id ?? field.question ?? ""}=${field.value ?? ""}`)
      .join("&");
  };
  return signature(before) === signature(after) && String(before?.url ?? "") === String(after?.url ?? "");
}

/**
 * Recognise the "you must sign in / create an account" step that ATS sites
 * (Workday, Greenhouse, Lever…) put in front of the application form. The
 * agent cannot create accounts, so report the wall instead of filling it.
 *
 * @param {any} snapshot
 * @returns {{wall: boolean, host: string | null}}
 */
export function detectAccountWall(snapshot) {
  let host = null;
  try {
    host = new URL(String(snapshot?.url ?? "")).hostname;
  } catch {
    host = null;
  }
  const ats =
    /(myworkdayjobs\.com|workday|greenhouse\.io|lever\.co|smartrecruiters\.com|ashbyhq\.com|zohorecruit\.com|workable\.com|icims\.com|taleo\.net|successfactors\.com|freshteam\.com|recruitee\.com|teamtailor\.com)/i.test(
      host ?? "",
    );
  if (!ats) return { wall: false, host };

  const text = `${snapshot?.title ?? ""} ${snapshot?.heading ?? ""} ${snapshot?.body_text ?? ""}`;
  const passwordField = (snapshot?.fields ?? []).some((field) =>
    /password|mot de passe/i.test(`${field.name ?? ""} ${field.id ?? ""} ${field.question ?? ""}`),
  );
  const authButton = (snapshot?.buttons ?? []).some((button) =>
    /^(sign in|log in|create (an )?account|register|se connecter|s'inscrire|créer un compte)$/i.test(
      String(button.text ?? "").trim(),
    ),
  );
  const authText = /(sign in|log in|create (an )?account|mot de passe|se connecter|créer un compte)/i.test(text);
  // A job page also shows "Sign In" in its header; only a dedicated auth route
  // or heading, or an actual password box, is a wall.
  const authRoute = /(login|log-in|signin|sign-in|register|create-?account|\/auth\b)/i.test(String(snapshot?.url ?? ""));
  const authHeading = /^(sign in|sign up|log in|create (an )?account|register)$/i.test(
    String(snapshot?.heading ?? snapshot?.title ?? "").trim(),
  );
  return {
    wall: passwordField || (authButton && authText && (authRoute || authHeading)),
    host,
  };
}

/**
 * @param {ManualApplyDriver} driver
 * @param {string} [extraLabel]
 * @returns {Promise<{text: string, selector: string, disabled: boolean} | null>}
 */
async function waitForSubmit(driver, extraLabel) {
  const extra = extraLabel ? new RegExp(extraLabel, "i") : null;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const snapshot = await driver.snapshot();
    const usable = (snapshot.buttons ?? []).filter((button) => !button.disabled);
    const found =
      usable.find((button) => /^submit(?: your)? application$/i.test(String(button.text).trim())) ??
      usable.find((button) =>
        /^(submit|send application|send|apply now|finish|complete application|postuler|candidater|envoyer|valider)$/i.test(
          String(button.text).trim(),
        ),
      ) ??
      (extra ? usable.find((button) => extra.test(String(button.text).trim())) : null);
    if (found) return found;
    await driver.wait(1000);
  }
  return null;
}

/**
 * @param {ManualApplyDriver} driver
 * @returns {Promise<any | null>}
 */
async function waitForConfirmation(driver) {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const snapshot = await driver.snapshot();
    const step = classifyFormStep(snapshot.url, snapshot.body_text);
    if (step === "submitted" || step === "already_applied") return snapshot;
    await driver.wait(1200);
  }
  return null;
}

/**
 * Some ATS (Teamtailor) hold the application until the candidate clicks a link mailed to them: the page after the
 * submit says "Verify your email" and the URL ends in `email_verification_needed`. Until that click the employer
 * has received nothing, so this is not a submission.
 *
 * @param {any} snapshot
 * @returns {boolean}
 */
export function emailVerificationNeeded(snapshot) {
  const text = `${snapshot?.url ?? ""} ${snapshot?.body_text ?? ""}`;
  return /email_verification|verify your e-?mail|verification (?:link|e-?mail)|confirm your e-?mail|check your (?:e-?mail|inbox)[^.]{0,80}(?:complete|confirm|finish|verify)/i.test(text);
}

/**
 * What to record as the confirmation when the form closed after a submit: the site's own sentence when the page
 * has one ("Thank you for your application! Your application was successfully submitted."), otherwise a note
 * that it said nothing.
 *
 * @param {any} snapshot
 * @returns {string}
 */
export function closedFormConfirmation(snapshot) {
  const text = String(snapshot?.body_text ?? "");
  const line = text
    .split(/\n+/)
    .map((entry) => entry.trim())
    .find((entry) => /thank you|successfully|has been (?:sent|submitted|received)|was (?:sent|submitted|received)|merci|candidature/i.test(entry) && entry.length < 240);
  return line
    ? `${line} (the form closed after submit)`
    : "(the application form closed after submit; the site showed no explicit message)";
}

/**
 * Weak confirmation: many ATS pages close the form and return to the posting
 * without an explicit "thank you" (Zoho Recruit does this). Losing every field
 * and the submit button right after a click is the site's own acknowledgement.
 *
 * @param {any} snapshot
 */
export function formClosedAfterSubmit(snapshot) {
  const fields = (snapshot?.fields ?? []).filter((field) => field.kind !== "file");
  const buttons = (snapshot?.buttons ?? []).filter((button) => !button.disabled);
  const submitLeft = buttons.some((button) =>
    /^(submit|submit application|apply|apply now|send application|send|envoyer|postuler|candidater)$/i.test(
      String(button.text ?? "").trim(),
    ),
  );
  return fields.length === 0 && !submitLeft && !snapshot?.captcha;
}
