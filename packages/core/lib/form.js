import { normalizeForSearch } from "./text.js";

/**
 * Generic in-page snapshot. It tags every interactive element with
 * `data-mcp-target` so the Node side can act through stable selectors, and
 * returns a serializable description of the current form.
 *
 * Deliberately portal-agnostic: it works on Bayt, TanitJobs, Keejob, Indeed and
 * third-party employer forms.
 */
export const FORM_SNAPSHOT_SCRIPT = `(() => {
  const clean = (value) => String(value == null ? '' : value).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
  const textOf = (el) => clean(el && (el.innerText || el.textContent));
  // "Name*", "Email* Required": the star, with or without the word, marks a required field.
  const requiredMark = /\\*\\s*(?:required)?\\s*$/i;
  const isVisible = (el) => {
    if (!el) return false;
    const kind = String(el.getAttribute('type') || '').toLowerCase();
    if (kind === 'hidden') return false;
    if (el.getClientRects().length === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    // A text box laid over a block with opacity 0 is a click catcher (Teamtailor's "join our talent pool"),
    // not a field. Checkboxes, radios and file inputs are often styled this way on purpose, so they stay.
    if (!['checkbox', 'radio', 'file'].includes(kind) && Number.parseFloat(style.opacity) < 0.05) return false;
    return true;
  };
  const labelText = (el) => {
    const ids = String(el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean);
    if (ids.length) {
      const joined = clean(ids.map((id) => textOf(document.getElementById(id))).join(' '));
      if (joined) return joined;
    }
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    if (el.id) {
      const label = document.querySelector('label[for="' + el.id.replace(/["\\\\]/g, '\\\\$&') + '"]');
      if (label && textOf(label)) return textOf(label);
    }
    const wrapping = el.closest('label');
    if (wrapping && textOf(wrapping)) return textOf(wrapping);
    return '';
  };
  const questionFor = (el) => {
    // Component-based forms (Zoho Recruit's cx-prop-label, many React kits)
    // carry the visible label as an attribute on an ancestor.
    let labelled = el;
    for (let depth = 0; depth < 6 && labelled; depth += 1) {
      const attribute = labelled.getAttribute && (labelled.getAttribute('cx-prop-label') || labelled.getAttribute('data-label'));
      const cleaned = clean(attribute);
      if (cleaned && cleaned.length < 120) return cleaned;
      labelled = labelled.parentElement;
    }
    // Keep a trailing "*": it is how many forms mark a field required, and the caller strips it for display.
    const direct = clean(labelText(el));
    if (direct && direct.length < 400) return direct;
    // Zoho Recruit and similar builders print the label in a sibling element
    // and never link it with for=/aria-labelledby.
    let sibling = el.previousElementSibling;
    for (let depth = 0; depth < 3 && sibling; depth += 1) {
      const text = clean(textOf(sibling));
      if (text && text.length < 60) return text;
      sibling = sibling.previousElementSibling;
    }
    const container = el.closest('div, li, td, fieldset');
    if (container) {
      const label = Array.from(container.querySelectorAll('label, .label, [class*="label"]')).find(
        (node) => !node.contains(el) && clean(textOf(node)),
      );
      const text = clean(textOf(label));
      if (text && text.length < 60) return text;
    }
    // Labels that are neither linked with for= nor wrapped around the input (Manatal careers pages, many
    // Bootstrap kits): the <label> sits in the field's group, outside the input's own wrapper. Climb until a
    // group holds exactly one label and use the one that precedes the input.
    let group = el.parentElement;
    for (let depth = 0; depth < 5 && group; depth += 1) {
      const labels = Array.from(group.querySelectorAll('label')).filter((node) => !node.contains(el) && clean(textOf(node)));
      if (labels.length > 1) break;
      if (labels.length === 1 && (labels[0].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        const text = clean(textOf(labels[0]));
        if (text && text.length < 120) return text;
      }
      group = group.parentElement;
    }
    let node = el.parentElement;
    for (let depth = 0; depth < 5 && node; depth += 1) {
      const heading = node.querySelector('legend, h2, h3, h4');
      const text = clean(textOf(heading).replace(/\\*\\s*$/, ''));
      if (text && text.length < 400) return text;
      node = node.parentElement;
    }
    return direct;
  };
  const groupQuestion = (group) => {
    const first = group[0];
    const fieldset = first.closest('fieldset');
    if (fieldset) {
      const legend = clean(textOf(fieldset.querySelector('legend')));
      if (legend) return legend;
    }
    const role = first.closest('[role="radiogroup"], [role="group"]');
    if (role) {
      const ids = String(role.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean);
      const joined = clean(ids.map((id) => textOf(document.getElementById(id))).join(' '));
      if (joined) return joined;
      const aria = clean(role.getAttribute('aria-label'));
      if (aria) return aria;
    }
    let node = first.parentElement;
    for (let depth = 0; depth < 6 && node; depth += 1) {
      const heading = node.querySelector('h1, h2, h3, h4, legend');
      const text = clean(textOf(heading).replace(/\\*\\s*$/, ''));
      if (text && text.length < 300 && !/^(yes|no|oui|non)$/i.test(text)) return text;
      node = node.parentElement;
    }
    return questionFor(first);
  };
  const optionLabel = (el) => {
    if (el.id) {
      const label = document.querySelector('label[for="' + el.id.replace(/["\\\\]/g, '\\\\$&') + '"]');
      if (label && textOf(label)) return textOf(label);
    }
    const wrapping = el.closest('label');
    if (wrapping && textOf(wrapping)) return textOf(wrapping);
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    // "<input type=checkbox> <span>I agree to the terms</span>": the text sits in the next sibling, and the value
    // ("checked", "on") says nothing about the option.
    const next = el.nextElementSibling;
    if (next && !/^(input|select|textarea|button)$/i.test(next.tagName)) {
      const near = clean(textOf(next));
      if (near && near.length < 200) return near;
    }
    return clean(el.value);
  };

  // Tags from an earlier snapshot must go: pages that re-render after a click (Recruitee's Apply tab) keep some old
  // elements, and two elements sharing "mcp10" make the driver type into whichever comes first.
  document.querySelectorAll('[data-mcp-target]').forEach((old) => old.removeAttribute('data-mcp-target'));
  let counter = 0;
  const tag = (el) => {
    const id = 'mcp' + counter;
    counter += 1;
    el.setAttribute('data-mcp-target', id);
    return id;
  };
  const selectorFor = (el) => '[data-mcp-target="' + tag(el) + '"]';
  const typeOf = (el) => el.tagName.toLowerCase() === 'input'
    ? String(el.getAttribute('type') || 'text').toLowerCase()
    : el.tagName.toLowerCase();

  const elements = Array.from(document.querySelectorAll('input, textarea, select'));
  let imageCaptcha = false;
  const fields = [];
  const seenGroups = new Set();

  for (const el of elements) {
    const type = typeOf(el);
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
    if (type !== 'file' && !isVisible(el)) continue;
    if (/recaptcha|g-recaptcha|hcaptcha/i.test(String(el.name || '') + ' ' + String(el.id || ''))) continue;
    if (el.closest('.g-recaptcha, .h-captcha, [data-sitekey]')) continue;
    // "Type below image text" (Zoho Recruit and others): a picture captcha only the human may solve. It is not a
    // field to answer but a hand-off, so report it as a captcha and keep it out of the fields. Zoho's box has no
    // name, id or label, only the placeholder, so this check runs before the nameless-input skip below.
    if (['text', 'search', 'tel', 'number', 'textarea'].includes(type) && /captcha|type below image|enter the (?:characters|code|text) (?:shown|in the image|below)/i.test(
      clean(el.getAttribute('placeholder')) + ' ' + String(el.name || '') + ' ' + String(el.id || '') + ' ' + labelText(el))) {
      imageCaptcha = true;
      continue;
    }
    if (type !== 'file' && !el.name && !el.id && !labelText(el)) continue;

    if (type === 'radio' || type === 'checkbox') {
      const groupKey = type + '::' + (el.name || el.id);
      if (seenGroups.has(groupKey)) continue;
      seenGroups.add(groupKey);
      const group = elements.filter((other) => {
        if (typeOf(other) !== type) return false;
        if ((other.name || other.id) !== (el.name || el.id)) return false;
        return isVisible(other);
      });
      const options = group.map((option) => ({
        label: optionLabel(option),
        value: String(option.value || ''),
        selected: !!option.checked,
        selector: selectorFor(option)
      }));
      const question = groupQuestion(group);
      const required = group.some((option) => option.required || option.getAttribute('aria-required') === 'true') || requiredMark.test(question);
      fields.push({
        index: fields.length,
        kind: type,
        selector: options[0].selector,
        name: el.name || null,
        id: el.id || null,
        question: clean(question.replace(requiredMark, '')),
        required,
        value: null,
        options
      });
      continue;
    }

    const selector = selectorFor(el);
    const rawQuestion = questionFor(el);
    // Site feedback widgets ("How was your experience on this website?") are not
    // application fields; counting them made the driver stop on the job page.
    if (/how was your experience|rate this|feedback widget/i.test(rawQuestion)) continue;
    if (/rating|feedback/i.test(String(el.className || '') + ' ' + String(el.name || '') + ' ' + String(el.id || ''))) continue;
    const placeholder = clean(el.getAttribute('placeholder'));
    const required = !!el.required || el.getAttribute('aria-required') === 'true' || requiredMark.test(rawQuestion) || /\\*\\s*$/.test(placeholder);
    const kind = type === 'file' ? 'file' : type === 'select' ? 'select' : el.tagName.toLowerCase() === 'textarea' ? 'textarea' : 'text';
    // Phone boxes with a country flag already show the dial code beside the input ("(+216)"); the box then wants
    // the national number only, and rejects "+216 28 ..." as invalid.
    let dialCode = null;
    if (type === 'tel' || /phone|mobile|tel/i.test(String(el.name || '') + ' ' + String(el.id || '') + ' ' + rawQuestion + ' ' + placeholder)) {
      let scope = el.parentElement;
      for (let depth = 0; depth < 3 && scope && !dialCode; depth += 1) {
        for (const node of scope.querySelectorAll('span, div, button, a, li')) {
          if (node.contains(el) || node.children.length > 2) continue;
          const match = /^\\(?\\+(\\d{1,4})\\)?$/.exec(clean(node.textContent));
          if (match) { dialCode = match[1]; break; }
        }
        scope = scope.parentElement;
      }
    }
    // File inputs are listed even when hidden (styled dropzones), so say whether this one is on screen.
    const visible = isVisible(el);
    const options = type === 'select'
      ? Array.from(el.options).map((option) => ({
          label: clean(option.text),
          value: String(option.value),
          selected: option.selected,
          selector: ''
        }))
      : [];
    fields.push({
      index: fields.length,
      kind,
      selector,
      visible,
      dialCode,
      multiple: type === 'select' ? !!el.multiple : false,
      name: el.name || null,
      id: el.id || null,
      question: clean(rawQuestion.replace(requiredMark, '')),
      placeholder,
      required,
      value: kind === 'file' ? null : String(el.value || ''),
      options
    });
  }

  const buttons = [];
  document.querySelectorAll('button, a[role="button"], input[type="submit"], input[type="button"]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = textOf(el) || clean(el.value);
    if (!text || text.length > 80) return;
    buttons.push({
      text,
      selector: selectorFor(el),
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true'
    });
  });
  // Some ATS pages hide the application form behind a plain hash link
  // ("Apply Now" -> href="#applicant-form"). Only action-labelled anchors are
  // collected, so navigation menus stay out of the button list.
  document.querySelectorAll('a[href^="#"]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = textOf(el);
    if (!text || text.length > 80) return;
    // "Apply with CV/Resume" (Michael Page style) and "continue as guest" are links too. "Apply with
    // LinkedIn/Google" is deliberately NOT matched: it would need the human's third-party login.
    if (!/^(apply( now)?|apply with (my )?(cv|resume|résumé)|continue as (a )?guest|apply as (a )?guest|continuer en tant qu['’]invité|postuler|candidater|je postule|submit( application)?|send application|envoyer( ma candidature)?)$/i.test(text)) return;
    buttons.push({
      text,
      selector: selectorFor(el),
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      reveal: true
    });
  });
  // SmartRecruiters and friends use a normal link ("I'm interested" -> /oneclick-ui/...).
  // It navigates, so it is a forward action but never a submit.
  document.querySelectorAll('a[href^="http"], a[href^="/"]').forEach((el) => {
    if (!isVisible(el)) return;
    const text = textOf(el);
    if (!text || text.length > 80) return;
    if (!/^(i'?m interested|i am interested|apply( now| for this job)?|postuler|candidater)$/i.test(text)) return;
    buttons.push({
      text,
      selector: selectorFor(el),
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true'
    });
  });

  const body = document.body ? String(document.body.innerText || '') : '';
  return {
    url: location.href,
    title: document.title,
    heading: clean(textOf(document.querySelector('h1'))) || null,
    body_text: body.slice(0, 12000),
    fields,
    buttons,
    captcha: imageCaptcha || !!document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], .g-recaptcha, .h-captcha, [data-sitekey]')
  };
})()`;

/** Build a unique CSS selector for an element discovered by the browser. */
export function selectorForTarget(target) {
  return `[data-mcp-target="${target}"]`;
}

/**
 * Classify a generic application page.
 *
 * @param {string} url
 * @param {string} text
 * @returns {"form" | "review" | "submitted" | "already_applied" | "challenge" | "closed" | "unknown"}
 */
export function classifyFormStep(url, text) {
  const haystack = String(text ?? "");
  // Only the actual interstitial wording counts: many ATS pages embed an
  // invisible reCAPTCHA and print the word "captcha" somewhere harmless.
  if (/just a moment|verify you are human|additional verification required|checking your browser/i.test(haystack)) {
    return "challenge";
  }
  if (/you(?:'ve| have) already applied|application (?:was )?already submitted/i.test(haystack)) {
    return "already_applied";
  }
  if (/no longer accepting applications|this job has expired|position has been filled/i.test(haystack)) {
    return "closed";
  }
  if (
    /application (?:has been|was) (?:successfully )?submitted|thank you for (?:your application|submitting)|thank you for applying|thanks for applying|successfully applied|application sent|your application is on its way|application submitted successfully|we (?:have )?received your application|merci pour votre candidature|candidature (?:bien )?envoyée|candidature reçue|success!?\s*thank you|we will get back to you soon/i.test(
      haystack,
    ) ||
    /thank-you|confirmation|success|submitted/i.test(url)
  ) {
    return "submitted";
  }
  if (/review (?:your )?application|review and submit|please review/i.test(haystack)) return "review";
  return "form";
}

/**
 * @param {string} question
 * @param {Array<{question_contains: string, answer: string}>} answers
 * @returns {string | null}
 */
export function resolveAnswer(question, answers) {
  const normalizedQuestion = normalizeForSearch(question);
  if (!normalizedQuestion) return null;
  let best = null;
  for (const entry of answers ?? []) {
    const needle = normalizeForSearch(entry.question_contains);
    if (!needle) continue;
    if (normalizedQuestion === needle) return entry.answer;
    if (normalizedQuestion.includes(needle)) {
      if (!best || needle.length > best.score) best = { answer: entry.answer, score: needle.length };
    }
  }
  return best?.answer ?? null;
}

/** Common honorific variants used by French and Tunisian portals. */
const OPTION_ALIASES = [
  [/^(mr|m|monsieur|sir)$/i, /^(mr|m|monsieur|sir)\.?$/i],
  [/^(mme|mrs|madame|ms)$/i, /^(mme|mrs|madame|ms)\.?$/i],
  [/^(mlle|mademoiselle|miss)$/i, /^(mlle|mademoiselle|miss)\.?$/i],
];

/**
 * @param {string} answer
 * @param {Array<{label: string, value: string, selected: boolean, selector: string}>} options
 * @returns {object | null}
 */
export function matchOption(answer, options) {
  const normalizedAnswer = normalizeForSearch(answer);
  if (!normalizedAnswer) return null;
  const selectable = (options ?? []).filter((option) => !/^select/i.test(String(option.label).trim()));
  for (const option of selectable) {
    if (normalizeForSearch(option.label) === normalizedAnswer) return option;
  }
  for (const option of selectable) {
    const label = normalizeForSearch(option.label);
    if (!label) continue;
    if (label.includes(normalizedAnswer) || normalizedAnswer.includes(label)) return option;
  }
  for (const [answerPattern, optionPattern] of OPTION_ALIASES) {
    if (answerPattern.test(normalizedAnswer)) {
      const match = selectable.find((option) => optionPattern.test(normalizeForSearch(option.label)));
      if (match) return match;
    }
  }
  const affirmative = /^(yes|y|true|oui|نعم)\b/.test(normalizedAnswer);
  const negative = /^(no|n|false|non|لا)\b/.test(normalizedAnswer);
  if (affirmative || negative) {
    const wanted = affirmative ? /^(yes|oui|نعم)\b/ : /^(no|non|لا)\b/;
    const match = selectable.find((option) => wanted.test(normalizeForSearch(option.label)));
    if (match) return match;
    // Drupal-style consent: a single checkbox labelled "on"/"1"/empty.
    if (affirmative && selectable.length === 1) return selectable[0];
  }
  return null;
}

/**
 * Pick the primary forward action: submit > continue > next > apply.
 *
 * @param {Array<{text: string, disabled: boolean}>} buttons
 * @returns {object | null}
 */
export function forwardButton(buttons) {
  const usable = (buttons ?? []).filter((button) => !button.disabled);
  const preferred = [
    /^submit (?:your )?application$/i,
    /^submit$/i,
    /^send$/i,
    /^apply(?: now)?$/i,
    /^i['’]?m interested$/i,
    /^i am interested$/i,
    /^apply for this job$/i,
    /^apply for (?:the |this )?(?:position|role|vacancy|opening|job)$/i,
    /^apply to this job$/i,
    /^send application$/i,
    /^postuler$/i,
    /^candidater$/i,
    /^envoyer(?: ma candidature)?$/i,
    // Workday "Start Your Application" box: prefer the resume-driven path,
    // then manual entry, then reusing a previous application.
    /^autofill with resume$/i,
    /^apply manually$/i,
    /^use my last application$/i,
    // Recruiter wizards: start with a CV, and when the email already has an account take the guest
    // path. The driver never signs in, so guest is always preferred over "Next" on a login prompt.
    /^apply with (?:my )?(?:cv|resume|résumé)$/i,
    /^continue as (?:a )?guest$/i,
    /^apply as (?:a )?guest$/i,
    /^continuer en tant qu['’]invité$/i,
    /^continue(?: to .+)?$/i,
    /^continuer$/i,
    /^next$/i,
    /^suivant$/i,
    /^save and continue$/i,
    /^review(?: application)?$/i,
    /^valider$/i,
  ];
  for (const pattern of preferred) {
    const match = usable.find((button) => pattern.test(String(button.text).trim()));
    if (match) return match;
  }
  return null;
}

/**
 * @typedef {Object} FormField
 * @property {number} index
 * @property {"text"|"textarea"|"select"|"radio"|"checkbox"|"file"} kind
 * @property {string} selector
 * @property {string|null} name
 * @property {string|null} id
 * @property {string} question
 * @property {boolean} required
 * @property {string|null} value
 * @property {Array<{label: string, value: string, selected: boolean, selector: string}>} options
 */

/**
 * Build a deterministic fill plan. Required fields without an answer are
 * reported, never guessed.
 *
 * @param {{fields: FormField[]}} snapshot
 * @param {Array<{question_contains: string, answer: string}>} answers
 * @param {{resumePath?: string, overwritePrefilled?: boolean}} [options]
 * @returns {{actions: Array<{field: FormField, action: string, value?: string, option?: object}>, missing: Array<{question: string, kind: string, options: string[]}>}}
 */
/**
 * Fields a person could fill right now. A file input counts only when it is on screen: landing pages
 * (Recruitee's "Job details | Apply" tabs) keep the whole form, file inputs included, hidden until
 * "Apply" is clicked, and a hidden input alone does not make that page a form.
 *
 * @param {{fields?: FormField[]}} snapshot
 */
export function fillableFields(snapshot) {
  return (snapshot.fields ?? []).filter((field) => field.kind !== "file" || field.visible !== false);
}

/**
 * Script that puts a date into a read-only picker input (flatpickr, Bootstrap datepickers), which refuses typing.
 * The answer is read as day/month/year ("03/04/2000", "03-04-2000", "03.04.2000") or ISO ("2000-04-03"), the
 * way Tunisian documents write dates. It returns what the input shows afterwards so the caller can verify.
 *
 * @param {string} selector
 * @param {string} answer
 * @returns {string}
 */
export function dateInputScript(selector, answer) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: 'no element' };
    const raw = ${JSON.stringify(String(answer))}.trim();
    let match = /^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})$/.exec(raw);
    let year, month, day;
    if (match) { year = +match[1]; month = +match[2]; day = +match[3]; }
    else {
      match = /^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})$/.exec(raw);
      if (!match) return { ok: false, reason: 'unreadable date ' + raw };
      day = +match[1]; month = +match[2]; year = +match[3];
    }
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return { ok: false, reason: 'impossible date ' + raw };
    if (el._flatpickr) {
      el._flatpickr.setDate(date, true);
    } else {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const pad = (n) => String(n).padStart(2, '0');
      setter.call(el, el.type === 'date' ? year + '-' + pad(month) + '-' + pad(day) : pad(day) + '/' + pad(month) + '/' + year);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { ok: !!el.value, value: el.value };
  })()`;
}

/**
 * "+216 20 123 456" typed into a box that already shows "(+216)" is read as 21621620123456 and refused. Drop the
 * dial code from the answer when the page shows it beside the input.
 *
 * @param {string} answer
 * @param {string | null | undefined} dialCode digits only, e.g. "216"
 * @returns {string}
 */
export function stripDialCode(answer, dialCode) {
  const text = String(answer ?? "");
  if (!dialCode) return text;
  const stripped = text.replace(new RegExp(`^\\s*(?:\\+|00)${dialCode}[\\s.-]*`), "");
  return stripped === text ? text : stripped.trim();
}

const CURRENCY_OPTION = /dollar|euro|dinar|riyal|dirham|pound|yen|franc|\b(usd|eur|tnd|aed|qar|sar|kwd|gbp|chf)\b/i;
const PERIOD_OPTION = /^(hourly|daily|weekly|monthly|yearly|annually|annual|per (hour|day|week|month|year)|hour|day|week|month|year)$/i;

/**
 * One label can cover several controls (Manatal's "Expected Salary": an amount box, a currency list and a
 * period list). Name them apart so an answer can address each: "(amount)", "(currency)", "(period)".
 *
 * @param {FormField[]} fields
 * @returns {FormField[]}
 */
export function disambiguateQuestions(fields) {
  const key = (field) => normalizeForSearch(field.question || "");
  const counts = new Map();
  for (const field of fields) {
    if (field.kind === "file" || field.kind === "radio" || field.kind === "checkbox") continue;
    const k = key(field);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return fields.map((field) => {
    const k = key(field);
    if (!k || (counts.get(k) ?? 0) < 2 || field.kind === "file" || field.kind === "radio" || field.kind === "checkbox") return field;
    let part = "";
    if (field.kind === "select") {
      const labels = (field.options ?? []).map((option) => String(option.label ?? "").trim()).filter((label) => label && !/^select|^--/i.test(label));
      // A currency list names many currencies in many ways ("Hong Kong Dollar", "Guatemalan Quetzal"), so
      // the count of recognisable ones matters more than their share.
      const currencyHits = labels.filter((label) => CURRENCY_OPTION.test(label)).length;
      const periodShare = labels.filter((label) => PERIOD_OPTION.test(label)).length / Math.max(labels.length, 1);
      part = periodShare > 0.5 ? "period" : currencyHits >= 3 && (labels.length >= 20 || currencyHits / Math.max(labels.length, 1) > 0.5) ? "currency" : "choice";
    } else {
      part = "amount";
    }
    const base = String(field.question).replace(/[:\s]+$/, "");
    return { ...field, question: `${base} (${part})` };
  });
}

export function planFormStep(rawSnapshot, answers, options = {}) {
  const snapshot = { ...rawSnapshot, fields: disambiguateQuestions(rawSnapshot.fields ?? []) };
  const actions = [];
  const missing = [];
  // Nothing to fill yet and an "Apply" control waits: the form is still folded away. Uploading into a hidden
  // input now would be lost when the form renders, so upload after the reveal.
  const revealPending =
    fillableFields(snapshot).length === 0 &&
    (snapshot.buttons ?? []).some((button) => !button.disabled && /^apply( now)?$/i.test(String(button.text ?? "").trim()));

  for (const field of snapshot.fields ?? []) {
    if (field.kind === "file" && revealPending) {
      actions.push({ field, action: "skip" });
      continue;
    }
    if (field.kind === "file") {
      // Upload the CV only to the resume slot: Zoho/iCIMS also expose hidden
      // inputs for photo and "autofill from resume", which must stay empty.
      const label = String(field.question || field.name || "").trim();
      const fileFields = (snapshot.fields ?? []).filter((other) => other.kind === "file");
      const isResume = /resume|\bcv\b|curriculum/i.test(label);
      const isPhoto = /photo|picture|image|avatar/i.test(label);
      const isAutofill = /autofill|easyresume|parse/i.test(`${label} ${field.name || ""}`);
      if (isAutofill) {
        actions.push({ field, action: "skip" });
      } else if (isPhoto) {
        if (options.photoPath) actions.push({ field, action: "fill", value: options.photoPath });
        else actions.push({ field, action: "skip" });
      } else if (options.resumePath && (isResume || fileFields.length === 1)) {
        actions.push({ field, action: "fill", value: options.resumePath });
      } else {
        actions.push({ field, action: "skip" });
      }
      continue;
    }

    const prefilled =
      field.kind === "radio" || field.kind === "checkbox"
        ? (field.options ?? []).some((option) => option.selected)
        : Boolean(field.value && String(field.value).trim());
    if (!field.required && prefilled && !options.overwritePrefilled) {
      actions.push({ field, action: "skip" });
      continue;
    }

    // Section headings often repeat for every field of an embedded form
    // (FreshTeam prints "Submit Your Application" above each input), so fall
    // back to the field name, id and placeholder before giving up.
    const answer =
      resolveAnswer(field.question || "", answers) ??
      resolveAnswer(field.name || "", answers) ??
      resolveAnswer(field.id || "", answers) ??
      resolveAnswer(field.placeholder || "", answers);
    if (
      (answer === null || answer === "") &&
      (field.kind === "radio" || field.kind === "checkbox") &&
      (field.options ?? []).length > 0
    ) {
      // Consent checkboxes: the label lives on the option, not on the question.
      const consent = (answers ?? []).find(
        (entry) =>
          /^(yes|y|true|oui|1)$/i.test(String(entry.answer).trim()) &&
          (field.options ?? []).some((option) =>
            normalizeForSearch(option.label).includes(normalizeForSearch(entry.question_contains)),
          ),
      );
      if (consent) {
        const option = (field.options ?? []).find((candidate) =>
          normalizeForSearch(candidate.label).includes(normalizeForSearch(consent.question_contains)),
        );
        if (option) {
          // Clicking a checkbox that is already ticked would untick it.
          actions.push({ field, action: option.selected ? "skip" : "click", option });
          continue;
        }
      }
    }
    if (answer === null || answer === "") {
      if (field.required) {
        missing.push({
          question: field.question || field.name || `field ${field.index}`,
          kind: field.kind,
          options: (field.options ?? []).map((option) => option.label),
        });
      }
      actions.push({ field, action: field.required ? "needs_answer" : "skip" });
      continue;
    }

    if (field.kind === "select" && field.multiple) {
      // Languages known, skills, countries: "English, French and Arabic" picks three options.
      const chosen = [];
      for (const part of String(answer).split(/\s*(?:[,;|]|\s+and\s+|\s+et\s+)\s*/i)) {
        const hit = matchOption(part, field.options);
        if (hit && !chosen.includes(hit)) chosen.push(hit);
      }
      if (chosen.length > 0) {
        actions.push({ field, action: "select", option: chosen[0], options: chosen });
        continue;
      }
    }
    if (field.kind === "select" || field.kind === "radio" || field.kind === "checkbox") {
      const option = matchOption(answer, field.options);
      if (option) {
        const already = field.kind !== "select" && option.selected;
        actions.push({ field, action: field.kind === "select" ? "select" : already ? "skip" : "click", option });
      } else if (field.required) {
        missing.push({
          question: field.question,
          kind: field.kind,
          options: (field.options ?? []).map((option) => option.label),
        });
        actions.push({ field, action: "needs_answer" });
      } else {
        actions.push({ field, action: "skip" });
      }
      continue;
    }

    actions.push({ field, action: "fill", value: stripDialCode(answer, field.dialCode) });
  }

  return { actions, missing };
}
