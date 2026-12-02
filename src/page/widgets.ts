import { normalize, pickOption } from "../match";
import { cleanText, type Widget } from "./scan";

/** "555-0100" and "5550100" are the same answer after a site's own formatting. */
const sameCharacters = (a: string, b: string) => a.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() === b.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() && a.length > 0;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sets a value the way typing would, so React and other frameworks notice it. */
function setNative(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  el.focus();
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Types into a search box with the key events search widgets listen for (Lever needs keydown). */
function typeSearch(el: HTMLInputElement, value: string) {
  const key = value.slice(-1) || "a";
  const keyEvent = (type: string) => el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  el.focus();
  keyEvent("keydown");
  keyEvent("keypress");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  keyEvent("keyup");
}

function blur(el: HTMLElement) {
  el.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
  el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  el.blur();
}

const pressed = (b: Element) => b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-checked") === "true" || /selected|active|checked/i.test(b.className);

const PICKED = "[class*=single-value i], [class*=singleValue i], [data-automation-id*=selectedItem i], [class*=pill i], [class*=chip i]";

function comboboxShown(el: HTMLInputElement): string {
  if (el.value.trim()) return el.value.trim();
  // The pick is shown next to the box: a "single value" (react-select) or a pill (Workday).
  // Only within this field's own wrapper: stop before a container that holds other questions.
  for (let n = el.parentElement, d = 0; n && d < 4; n = n.parentElement, d++) {
    if (n.querySelectorAll("input:not([type=hidden]), select, textarea, [aria-haspopup=listbox]").length > 1) break;
    const picked = n.querySelector(PICKED);
    if (picked && cleanText(picked)) return cleanText(picked);
  }
  return "";
}

/** A dropdown button's shown value; "Select One" and similar mean nothing is chosen. */
function buttonShown(el: HTMLElement): string {
  const t = cleanText(el) || el.getAttribute("aria-label") || "";
  return /^(select|choose|pick)\b|^-+$|^none selected$/i.test(t.trim()) ? "" : t.trim();
}

/** The field's current answer, or "" when it has none. */
export function currentValue(w: Widget): string {
  switch (w.type) {
    case "text":
      return w.el.value.trim();
    case "select":
      return w.el.value === "" ? "" : (w.el.selectedOptions[0]?.text.trim() ?? "");
    case "radios":
    case "checkboxes": {
      const on = w.els.filter((e) => e.checked);
      return on.map((e) => e.labels?.[0]?.textContent?.trim() || e.value).join(", ");
    }
    case "checkbox":
      return w.el.checked ? "checked" : "";
    case "buttons": {
      const on = w.els.find(pressed);
      return on ? cleanText(on) : "";
    }
    case "combobox":
      return comboboxShown(w.el);
    case "listbutton":
      return buttonShown(w.el);
    case "file":
      return w.el.files?.length ? w.el.files[0].name : "";
  }
}

function optionOf(els: HTMLInputElement[], options: string[], value: string): HTMLInputElement | undefined {
  const i = options.findIndex((o) => o === value);
  return i >= 0 ? els[i] : undefined;
}

/**
 * Writes an exact value (an option's text for choices) and reports whether it stuck.
 * `options` are the option texts the scanner found, in the same order as the elements.
 */
export async function write(w: Widget, value: string, options: string[] = []): Promise<boolean> {
  switch (w.type) {
    case "text":
      setNative(w.el, value);
      blur(w.el);
      return w.el.value === value || sameCharacters(w.el.value, value);
    case "select": {
      const opt = [...w.el.options].find((o) => o.text.trim() === value);
      if (!opt) return false;
      setNative(w.el, opt.value);
      return w.el.value === opt.value;
    }
    case "radios":
    case "checkboxes": {
      const target = optionOf(w.els, options, value);
      if (!target) return false;
      if (!target.checked) target.click();
      return target.checked;
    }
    case "checkbox": {
      const want = normalize(value) === "yes";
      if (w.el.checked !== want) w.el.click();
      return w.el.checked === want;
    }
    case "buttons": {
      const target = w.els.find((b) => cleanText(b) === value || b.textContent?.trim() === value);
      if (!target) return false;
      target.click();
      await sleep(50);
      const yes = normalize(value) === "yes";
      return pressed(target) || (!!w.checkbox && w.checkbox.checked === yes && w.els.some(pressed));
    }
    case "combobox":
      return chooseFromCombobox(w.el, value);
    case "listbutton":
      return chooseFromListButton(w.el, value);
    case "file":
      return false; // uploads go through upload()
  }
}

// Comboboxes: searchable dropdowns whose options exist only while open.

const visibleListboxes = (doc: Document) => [...doc.querySelectorAll("[role=listbox]")].filter((l) => l.getClientRects().length > 0);

/** Option lists that were already showing before a dropdown was opened; anything new belongs to it. */
const listsBeforeOpen = new WeakMap<HTMLElement, Set<Element>>();

function listboxFor(el: HTMLElement): Element | null {
  const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
  const byId = id ? el.ownerDocument.getElementById(id) : null;
  if (byId) return byId;
  // Look inside this dropdown's own wrapper.
  for (let n = el.parentElement, d = 0; n && d < 5; n = n.parentElement, d++) {
    const list = n.querySelector("[role=listbox]");
    if (list) {
      if (n.querySelectorAll("[role=combobox], [aria-haspopup=listbox]").length === 1) return list;
      break;
    }
  }
  // Or a list that appeared elsewhere on the page when it opened (Workday puts them at the end).
  const before = listsBeforeOpen.get(el);
  if (!before) return null;
  const fresh = visibleListboxes(el.ownerDocument).filter((l) => !before.has(l));
  return fresh.length === 1 ? fresh[0] : null;
}

/** Plain suggestion lists without ARIA roles, like Lever's location results. */
export const SUGGESTIONS = ".dropdown-results";

function readOptions(el: HTMLElement): HTMLElement[] {
  const list = listboxFor(el);
  if (list) return [...list.querySelectorAll<HTMLElement>("[role=option]")];
  const plain = el.parentElement?.querySelector(SUGGESTIONS);
  return plain ? [...plain.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.getClientRects().length > 0) : [];
}

async function waitForOptions(el: HTMLElement, ms: number): Promise<HTMLElement[]> {
  const until = Date.now() + ms;
  for (;;) {
    const found = readOptions(el);
    if (found.length || Date.now() > until) return found;
    await sleep(60);
  }
}

function open(el: HTMLElement) {
  listsBeforeOpen.set(el, new Set(visibleListboxes(el.ownerDocument)));
  el.focus();
  press(el); // Greenhouse opens on mouse-up from a wrapper, so a full press is needed
  if (!readOptions(el).length) el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }));
}

function close(el: HTMLElement) {
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  blur(el);
}

/** Opens the combobox and lists its options without choosing one. Empty if it only shows options after typing. */
export async function comboboxOptions(el: HTMLInputElement): Promise<string[]> {
  open(el);
  const opts = await waitForOptions(el, 600);
  const texts = opts.map((o) => cleanText(o));
  close(el);
  return texts;
}

/** A full mouse press: some widgets act on mousedown, others on mouseup or click. */
function press(el: HTMLElement) {
  const init = { bubbles: true, cancelable: true, button: 0, view: window };
  el.dispatchEvent(new MouseEvent("mousedown", init));
  el.dispatchEvent(new MouseEvent("mouseup", init));
  el.click();
}

/** Still says it's closed after a press, and shows nothing: this dropdown isn't responding. */
const unresponsive = (el: HTMLInputElement) => el.getAttribute("aria-expanded") === "false" && !readOptions(el).length;

async function chooseFromCombobox(el: HTMLInputElement, value: string): Promise<boolean> {
  open(el);
  let opts = await waitForOptions(el, 600);
  if (unresponsive(el)) return false;
  let target = opts.find((o) => cleanText(o) === value);
  if (!target) {
    // A search box (like a location field): type, then take the single suggestion that fits.
    typeSearch(el, value);
    await sleep(400);
    opts = await waitForOptions(el, 1200);
    if (!opts.length && /search/i.test(`${el.getAttribute("data-automation-id")} ${el.placeholder}`)) {
      // Workday-style search boxes only search when you press Enter.
      listsBeforeOpen.set(el, new Set(visibleListboxes(el.ownerDocument)));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true }));
    }
    if (!opts.length) opts = await waitForOptions(el, 4000); // location searches call a server
    const texts = opts.map((o) => cleanText(o));
    const exact = pickOption(value, texts);
    const containing = texts.filter((t) => normalize(t).startsWith(normalize(value)));
    const chosen = exact ?? (containing.length === 1 ? containing[0] : undefined);
    target = chosen === undefined ? undefined : opts[texts.indexOf(chosen)];
  }
  if (!target) {
    setNative(el, "");
    close(el);
    return false;
  }
  const chosenText = cleanText(target);
  press(target);
  await sleep(100);
  blur(el);
  await sleep(300); // some boxes clear themselves shortly after losing focus if nothing was picked
  const shown = normalize(comboboxShown(el));
  // Some pickers show a short form of the choice, e.g. "+1" for "Canada +1".
  return shown !== "" && (shown === normalize(chosenText) || normalize(chosenText).includes(shown));
}

/** Text a search combobox should be filled with after picking, used in the report. */
export function shownValue(w: Widget): string {
  return currentValue(w);
}

export interface ResumeFile {
  name: string;
  type: string;
  base64: string;
}

export function upload(el: HTMLInputElement, resume: ResumeFile): boolean {
  const bytes = Uint8Array.from(atob(resume.base64), (c) => c.charCodeAt(0));
  const file = new File([bytes], resume.name, { type: resume.type });
  const dt = new DataTransfer();
  dt.items.add(file);
  el.files = dt.files;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return el.files?.[0]?.name === resume.name;
}

// Dropdown buttons ("Select One"): press, pick from the list that opens, check the button shows it.

/** Opens the dropdown and returns its options, leaving it open for chooseFromListButton. */
export async function listButtonOptions(el: HTMLElement): Promise<string[]> {
  open(el);
  return (await waitForOptions(el, 1500)).map((o) => cleanText(o));
}

export function closeListButton(el: HTMLElement) {
  close(el);
  el.ownerDocument.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
}

async function chooseFromListButton(el: HTMLElement, value: string): Promise<boolean> {
  let opts = readOptions(el);
  if (!opts.length) {
    open(el);
    opts = await waitForOptions(el, 1500);
  }
  const target = opts.find((o) => cleanText(o) === value);
  if (!target) {
    closeListButton(el);
    return false;
  }
  target.scrollIntoView?.({ block: "nearest" });
  press(target);
  await sleep(250);
  return normalize(buttonShown(el)) === normalize(value);
}
