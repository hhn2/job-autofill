import { answerField, fillPage, revealField } from "../page/fill";
import { findByKey, scan } from "../page/scan";
import type { Request, Response } from "./messages";

// Injected on demand when you press Fill, into every frame of the tab you've allowed
// (including application forms embedded in a company's career page).
// Only the frame that actually holds the form answers; the others stay silent.
const CAPTCHA_HOSTS = /captcha|recaptcha|hcaptcha|arkoselabs|funcaptcha|challenges\.cloudflare|geo\.captcha-delivery|datadome/i;

const flag = window as unknown as { __jobAutofillLoaded?: boolean };
if (!flag.__jobAutofillLoaded) {
  flag.__jobAutofillLoaded = true;
  chrome.runtime.onMessage.addListener(listener);
}

function listener(msg: Request, _sender: chrome.runtime.MessageSender, reply: (r: Response) => void): boolean {
  if (msg.type === "fill") {
    // CAPTCHA and bot-check frames are yours to solve; a frame with one or two boxes isn't the application.
    if (CAPTCHA_HOSTS.test(location.hostname) || scan(document).length < 3) return false;
    fillPage({ facts: msg.facts, resume: msg.resume, context: msg.context }).then((report) =>
      reply({ type: "filled", report, url: location.href }),
    );
    return true;
  }
  if (!findByKey(document, msg.key)) return false;
  if (msg.type === "answer") {
    answerField(msg.key, msg.value).then((field) => reply({ type: "answered", field }));
    return true;
  }
  revealField(msg.key);
  reply({ type: "revealed" });
  return false;
}
