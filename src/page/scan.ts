import type { FieldKind } from "../match";

/** How a question is answered on the page. */
export type Widget =
  | { type: "text"; el: HTMLInputElement | HTMLTextAreaElement }
  | { type: "select"; el: HTMLSelectElement }
  | { type: "radios"; els: HTMLInputElement[] }
  | { type: "checkboxes"; els: HTMLInputElement[] }
  | { type: "checkbox"; el: HTMLInputElement }
  | { type: "buttons"; els: HTMLButtonElement[]; checkbox?: HTMLInputElement }
  | { type: "combobox"; el: HTMLInputElement }
  /** A button that opens an option list, often placed far away at the end of the page (Workday). */
  | { type: "listbutton"; el: HTMLElement }
  | { type: "file"; el: HTMLInputElement };

export interface Field {
  key: string;
  label: string;
  required: boolean;
  kind: FieldKind;
  /** Known options. Comboboxes only reveal theirs once opened. */
  options?: string[];
  widget: Widget;
}

const KEY = "data-autofill-key";
let nextKey = 1;

/** The element that carries a field's key. Stable across rescans. */
function anchor(w: Widget): Element {
  return "el" in w ? w.el : w.els[0];
}

function keyOf(w: Widget): string {
  const a = anchor(w);
  if (!a.hasAttribute(KEY)) a.setAttribute(KEY, `f${nextKey++}`);
  return a.getAttribute(KEY)!;
}

export function findByKey(doc: Document, key: string): Element | null {
  return doc.querySelector(`[${KEY}="${key}"]`);
}

const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "search"]);

function visible(el: Element): boolean {
  if (el.closest("[aria-hidden=true], [hidden], [inert]")) return false;
  const style = getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none") return false;
  return el.getClientRects().length > 0;
}

/** File inputs are usually hidden behind a styled button; check their surroundings instead. */
function fileVisible(el: HTMLInputElement): boolean {
  if (el.closest("[hidden], [inert]")) return false;
  const box = el.parentElement;
  return !box || box.getClientRects().length > 0;
}

const CONTROLS = "input, select, textarea, button";

export function cleanText(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy
    .querySelectorAll(`${CONTROLS}, ul, ol, [aria-live], [role=alert], [class*=error i], [class*=loading i], [class*=dropdown-results i]`)
    .forEach((n) => n.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

function byId(doc: Document, ids: string): string {
  return ids
    .split(/\s+/)
    .map((id) => doc.getElementById(id))
    .filter((n): n is HTMLElement => !!n)
    .map(cleanText)
    .join(" ")
    .trim();
}

/** Labels that belong to a single option (a radio's or checkbox's own text), not to a question. */
function isOptionLabel(doc: Document, el: Element): boolean {
  if (el.querySelector("input[type=radio], input[type=checkbox]")) return true;
  const target = el.getAttribute("for");
  const forEl = target ? doc.getElementById(target) : null;
  return !!forEl && forEl instanceof HTMLInputElement && (forEl.type === "radio" || forEl.type === "checkbox");
}

/** Question titles, strongest first: a real label beats nearby description text. */
const STRONG_TITLE = "legend, label, .text, [class*=label i], [class*=question-title i]";
const WEAK_TITLE = "[class*=title i], h2, h3, h4, p";

/** The question text above a control or group: the nearest preceding title in a nearby container. */
function containerQuestion(doc: Document, first: Element): string {
  let node: Element | null = first.parentElement;
  for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
    for (const selector of [STRONG_TITLE, WEAK_TITLE]) {
      const titles = [...node.querySelectorAll(selector)].filter(
        (t) =>
          !t.querySelector(CONTROLS) &&
          !isOptionLabel(doc, t) &&
          !t.contains(first) &&
          t.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING &&
          cleanText(t).length > 0,
      );
      if (titles.length) return cleanText(titles[titles.length - 1]);
    }
  }
  return "";
}

function ownLabel(doc: Document, el: HTMLElement): string {
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const t = byId(doc, labelledBy);
    if (t) return t;
  }
  if (el.id) {
    const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (l && cleanText(l)) return cleanText(l);
  }
  const wrap = el.closest("label");
  if (wrap) {
    const inner = wrap.querySelector("[class*=label i]");
    const t = cleanText(inner ?? wrap);
    if (t) return t;
  }
  return el.getAttribute("aria-label")?.trim() ?? "";
}

/** Upload buttons are often labelled "Attach"; the real question is the group around them. */
const GENERIC_UPLOAD = /^(attach|upload( file)?|choose( a)? file|browse|select( a)? file|drop .*|add file)$/i;

function fileLabel(doc: Document, el: HTMLInputElement): string {
  const own = ownLabel(doc, el);
  if (own && !GENERIC_UPLOAD.test(own)) return own;
  const group = el.closest("[role=group][aria-labelledby]");
  const fromGroup = group ? byId(doc, group.getAttribute("aria-labelledby")!) : "";
  return fromGroup || containerQuestion(doc, el) || own;
}

function optionText(doc: Document, input: HTMLInputElement): string {
  return ownLabel(doc, input) || input.value;
}

function isRequired(el: Element, label: string): boolean {
  return (
    (el as HTMLInputElement).required ||
    el.getAttribute("aria-required") === "true" ||
    /[*✱]\s*$/.test(label) ||
    !!el.closest(".required-field, [class*=required i]:not(label)")
  );
}

/** Every answerable question currently visible, in page order. */
export function scan(doc: Document): Field[] {
  const fields: Field[] = [];
  const used = new Set<Element>();

  const add = (label: string, kind: FieldKind, widget: Widget, requiredFrom: Element, options?: string[]) => {
    fields.push({ key: keyOf(widget), label, kind, widget, options, required: isRequired(requiredFrom, label) });
  };

  // Yes/No button pairs (Ashby), backed by a hidden checkbox.
  for (const group of doc.querySelectorAll("[class*=yesno i]")) {
    const els = [...group.querySelectorAll("button")];
    if (els.length < 2 || !visible(group)) continue;
    const checkbox = group.querySelector<HTMLInputElement>("input[type=checkbox]") ?? undefined;
    els.forEach((b) => used.add(b));
    if (checkbox) used.add(checkbox);
    const label = containerQuestion(doc, els[0]);
    add(label, "choice", { type: "buttons", els, checkbox }, checkbox ?? group, els.map((b) => cleanText(b) || b.textContent!.trim()));
  }

  // Dropdown buttons ("Select One") that open an option list.
  for (const el of doc.querySelectorAll<HTMLElement>("button[aria-haspopup=listbox], [role=button][aria-haspopup=listbox], [role=combobox]:not(input)")) {
    if (used.has(el) || !visible(el) || el.closest("[role=listbox]")) continue;
    used.add(el);
    add(ownLabel(doc, el) || containerQuestion(doc, el), "choice", { type: "listbutton", el }, el);
  }

  const controls = [...doc.querySelectorAll<HTMLElement>("input, select, textarea")];
  for (const el of controls) {
    if (used.has(el)) continue;

    if (el instanceof HTMLInputElement && el.type === "file") {
      if (!fileVisible(el)) continue;
      used.add(el);
      add(fileLabel(doc, el), "file", { type: "file", el }, el);
      continue;
    }

    if (!visible(el) || (el as HTMLInputElement).disabled) continue;
    if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.type)) continue;
    if (/captcha/i.test(`${el.getAttribute("name")} ${el.id}`)) continue;

    if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) {
      const group = groupOf(doc, el, controls).filter((g) => !used.has(g) && visible(g));
      group.forEach((g) => used.add(g));
      if (el.type === "radio" || group.length > 1) {
        const label = containerQuestion(doc, group[0]);
        const options = group.map((g) => optionText(doc, g));
        const widget: Widget = el.type === "radio" ? { type: "radios", els: group } : { type: "checkboxes", els: group };
        add(label, "choice", widget, group[0], options);
      } else {
        add(ownLabel(doc, el) || containerQuestion(doc, el), "checkbox", { type: "checkbox", el }, el);
      }
      continue;
    }

    used.add(el);
    const label = ownLabel(doc, el) || containerQuestion(doc, el) || el.getAttribute("placeholder") || "";
    if (el instanceof HTMLSelectElement) {
      const options = [...el.options].filter((o) => o.value !== "" && !o.disabled).map((o) => o.text.trim());
      add(label, "choice", { type: "select", el }, el, options);
    } else if (el instanceof HTMLInputElement && isSearchBox(el)) {
      add(label, "choice", { type: "combobox", el }, el);
    } else if (el instanceof HTMLTextAreaElement) {
      add(label, "textarea", { type: "text", el }, el);
    } else if (el instanceof HTMLInputElement) {
      add(label, "text", { type: "text", el }, el);
    }
  }
  // Page order, so the summary reads top to bottom.
  return fields.sort((a, b) => (anchor(a.widget).compareDocumentPosition(anchor(b.widget)) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

/** Text boxes that pick from suggestions rather than accepting free text. */
export function isSearchBox(el: HTMLInputElement): boolean {
  return (
    el.getAttribute("role") === "combobox" ||
    !!el.parentElement?.querySelector(".dropdown-results") ||
    /search/i.test(el.getAttribute("data-automation-id") ?? "")
  );
}

/** Radios share a name. Checkbox groups share a name, or else a fieldset (Ashby names each box separately). */
function groupOf(doc: Document, el: HTMLInputElement, controls: HTMLElement[]): HTMLInputElement[] {
  const same = (c: HTMLElement): c is HTMLInputElement => c instanceof HTMLInputElement && c.type === el.type;
  if (el.name) {
    const named = controls.filter(same).filter((c) => c.name === el.name && c.form === el.form);
    if (named.length > 1 || el.type === "radio") return named;
  }
  const fieldset = el.closest("fieldset");
  if (fieldset && el.type === "checkbox") {
    const boxes = [...fieldset.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    if (boxes.length > 1) return boxes;
  }
  return [el];
}

/** The page's job location, when it plainly names one country. */
export function detectJobCountry(doc: Document): "ca" | "us" | undefined {
  const text = [...doc.querySelectorAll("[class*=location i], [id*=location i], title, h1")]
    .filter((n) => !n.closest("form, label") && !n.matches(CONTROLS))
    .map((n) => n.textContent ?? "")
    .join(" | ")
    .toLowerCase();
  const ca = /\bcanada\b|toronto|vancouver|montr[eé]al|waterloo|ottawa|calgary|edmonton|kitchener/.test(text);
  const us = /united states|\busa\b|new york|san francisco|seattle|boston|chicago|austin|los angeles|menlo park|palo alto|mountain view|denver|atlanta|miami|washington,? d\.?c/.test(text);
  return ca === us ? undefined : ca ? "ca" : "us";
}
