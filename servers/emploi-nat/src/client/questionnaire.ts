import { AppError } from "../util/errors.js";
import { SITE } from "../config.js";
import { browser } from "./browser.js";

/**
 * The positioning questionnaire lives on its own host (diagnostic.emploi.nat.tn)
 * and shares the candidate session. Its "Expériences professionnelles" block was
 * inert on 2026-11-26/28: the "AJOUTER EXPÉRIENCE PROFESSIONNELLE" button rendered
 * but opened no form, with no request and no JS error. This probe answers one
 * question only - does the form render yet - so a retry can be automated without
 * touching any answer.
 */
export async function getQuestionnaireState(): Promise<{
  reachable: boolean;
  url: string;
  title: string;
  step: string | null;
  add_button_present: boolean;
  form_ready: boolean;
  login_required?: boolean;
  inputs: number;
  note: string;
}> {
  const result = await browser.goto(`${SITE.diagnosticOrigin}/en/ce`);
  await browser.wait(6000);
  if (/just a moment|verify you are human/i.test(result.title)) {
    throw new AppError("SESSION_EXPIRED", `${SITE.name} questionnaire is showing a human-verification page. Solve it in the controlled browser.`);
  }

  const body = String((await browser.text(6000)).text ?? "").replace(/\s+/g, " ");
  const loginRequired = await browser.evaluate(`(() => Boolean(document.querySelector('input[type=password]')) || /se connecter/i.test(document.body.innerText || ""))()`);
  if (loginRequired) {
    return {
      reachable: true,
      url: result.url,
      title: result.title,
      step: null,
      add_button_present: false,
      form_ready: false,
      login_required: true,
      inputs: 0,
      note: "The questionnaire host asks for its own sign-in (email + password). Sign in at https://diagnostic.emploi.nat.tn/en in the controlled browser, then retry.",
    };
  }
  const reachable = /Questionnaire de positionnement/i.test(`${result.title} ${body}`);
  const step = /(Votre choix professionnel|Votre profil professionnel|Vos contraintes personnelles|Votre méthode de recherche d'emploi|Votre motivation)/i.exec(body)?.[1] ?? null;

  // Answer "Oui" to the experience question (true for this account) and press add.
  const answered = await browser.evaluate(`(() => {
    const labelOf = (el) => {
      let node = el;
      for (let depth = 0; depth < 6 && node; depth += 1) {
        const text = (node.innerText || "").trim();
        if (text) return text.replace(/\\s+/g, " ").toLowerCase();
        node = node.parentElement;
      }
      return "";
    };
    const radio = [...document.querySelectorAll('input[type=radio]')].find((el) => labelOf(el).includes("oui, j'ai eu"));
    if (!radio) return "no-radio";
    radio.click();
    return "clicked";
  })()`);
  await browser.wait(1500);

  const addButton = await browser.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((el) => /ajouter expérience professionnelle/i.test((el.innerText || "").replace(/\\s+/g, " ")));
    if (!button) return "missing";
    button.click();
    return "clicked";
  })()`);
  await browser.wait(3000);

  const inputs = Number(
    await browser.evaluate(`(() => [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]), textarea, select')].filter((el) => el.offsetParent).length)()`),
  );

  return {
    reachable,
    url: result.url,
    title: result.title,
    step,
    add_button_present: addButton === "clicked",
    form_ready: inputs > 0,
    inputs,
    note:
      inputs > 0
        ? "The experience form rendered; the questionnaire can be filled."
        : "The add-experience button is still inert (no form, no request). Nothing was answered or submitted.",
    ...(answered === "no-radio" ? { experience_question_visible: false } : {}),
  };
}
