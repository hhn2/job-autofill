import { classifyButton } from "../buttons";
import { decide, type Context, type Decision, type Facts, type Question } from "../match";
import type { FieldReport, PageReport } from "./report";
import { cleanText, detectJobCountry, findByKey, scan, type Field } from "./scan";
import { closeListButton, comboboxOptions, currentValue, listButtonOptions, sleep, upload, write, type ResumeFile } from "./widgets";

export interface FillOptions {
  facts: Facts;
  resume?: ResumeFile;
  context?: Context;
  /** Longest wait for the page to go quiet, e.g. while it parses your resume. */
  settleMs?: number;
  maxPages?: number;
}

/** Everything reported on the current page so far, by field key. */
const reports = new Map<string, FieldReport>();

export async function fillPage(opts: FillOptions): Promise<PageReport> {
  const settleMs = opts.settleMs ?? 4000;
  const context: Context = { jobCountry: opts.context?.jobCountry ?? detectJobCountry(document) };
  let pagesAdvanced = 0;
  forgetGone();

  for (;;) {
    await fillVisible(opts, context, settleMs);
    const step = nextStep();
    if (step.kind !== "next") return summary(step.kind, pagesAdvanced, context);
    if (pagesAdvanced >= (opts.maxPages ?? 10)) return summary("page-limit", pagesAdvanced, context);
    const before = new Set(scan(document).map((f) => f.key));
    step.button.click();
    await settle(settleMs);
    // The site refused to move on (usually an error message): stop instead of pressing again.
    const after = scan(document).map((f) => f.key);
    if (after.length && after.filter((k) => before.has(k)).length >= after.length / 2) {
      return summary("next-blocked", pagesAdvanced, context);
    }
    pagesAdvanced++;
  }
}

/**
 * Questions still waiting on you that are no longer on the page: you answered them and moved on
 * yourself. Single-page sites (Workday) swap each step's questions in place, so they'd linger.
 */
function forgetGone() {
  const present = new Set(scan(document).map((f) => f.key));
  for (const [key, r] of reports) if (r.status === "needs-you" && !present.has(key)) reports.delete(key);
}

function summary(stoppedAt: PageReport["stoppedAt"], pagesAdvanced: number, context: Context): PageReport {
  return { fields: [...reports.values()], stoppedAt, pagesAdvanced, jobCountry: context.jobCountry };
}

async function fillVisible(opts: FillOptions, context: Context, settleMs: number) {
  const before = scan(document);
  const hadValue = new Set(before.filter((f) => currentValue(f.widget) !== "").map((f) => f.key));

  // Your resume goes first, so the site's parser runs before anything else is filled.
  let uploaded = false;
  for (const f of before) {
    if (f.widget.type !== "file" || reports.has(f.key)) continue;
    const d = decide(question(f), opts.facts, context);
    if (d.action !== "resume") continue;
    if (hadValue.has(f.key)) record(f, { status: "kept", value: currentValue(f.widget) });
    else if (!opts.resume) record(f, { status: "needs-you", reason: "missing-fact", saveAs: "resume" });
    else if (upload(f.widget.el, opts.resume)) {
      record(f, { status: "uploaded", value: opts.resume.name });
      uploaded = true;
    } else record(f, { status: "needs-you", reason: "did-not-stick" });
  }
  if (uploaded) await settle(settleMs);

  // Fill, then rescan for follow-up questions that appear after an answer.
  // Each field is tried once per run; unanswered ones are retried on your next click of Fill.
  const triedThisRun = new Set<string>();
  for (let pass = 0; pass < 4; pass++) {
    const fields = scan(document).filter((f) => !triedThisRun.has(f.key) && needsWork(f));
    if (!fields.length) break;
    for (const f of fields) {
      triedThisRun.add(f.key);
      await fillOne(f, opts.facts, context, hadValue.has(f.key));
    }
    await settle(Math.min(settleMs, 600));
  }
}

function needsWork(f: Field): boolean {
  const r = reports.get(f.key);
  if (!r) return true;
  if (r.status !== "needs-you") return false;
  // You may have answered it on the page yourself since the last run.
  if (currentValue(f.widget) !== "") {
    record(f, { status: "kept", value: currentValue(f.widget) });
    return false;
  }
  return true; // try again: you may have saved the fact since
}

function question(f: Field, options = f.options): Question {
  return { label: f.label, kind: f.kind, options, required: f.required };
}

async function fillOne(f: Field, facts: Facts, context: Context, hadValueAtStart: boolean) {
  const now = currentValue(f.widget);
  let options = f.options;
  if (f.widget.type === "combobox" && !hadValueAtStart) options = await comboboxOptions(f.widget.el);
  if (f.widget.type === "listbutton" && now === "") options = await listButtonOptions(f.widget.el);
  // A combobox that only shows options after typing is treated as text: its value is searched for.
  const q = f.widget.type === "combobox" && !options?.length ? { ...question(f, undefined), kind: "text" as const } : question(f, options);
  let d = decide(q, facts, context);
  if (f.widget.type === "combobox" && d.action === "ask" && d.reason === "no-option") {
    // Long lists (schools) only show part of their options; search for your saved answer instead.
    const asText = decide({ ...q, kind: "text", options: undefined }, facts, context);
    if (asText.action === "fill") d = asText;
  }

  if (d.action === "leave") return record(f, { status: "left", reason: "consent" });
  if (hadValueAtStart && now !== "") return record(f, { status: "kept", value: now });
  if (f.widget.type === "file") {
    if (d.action === "ask") return record(f, { status: "needs-you", reason: d.reason });
    if (now !== "") return record(f, { status: "kept", value: now });
    return record(f, { status: "needs-you", reason: "missing-fact", saveAs: "resume" });
  }

  if (now !== "") {
    // Filled after we started: the site's resume parser. Correct it only from a saved fact.
    if (d.action !== "fill") return record(f, { status: "parsed", value: now });
    if (sameValue(now, d.value)) return record(f, { status: "filled", value: now, factId: d.factId });
    const ok = await write(f.widget, d.value, options);
    return record(f, ok ? { status: "corrected", value: d.value, factId: d.factId } : needs(d, options, "did-not-stick"));
  }

  if (d.action !== "fill") {
    if (f.widget.type === "listbutton") closeListButton(f.widget.el);
    return record(f, needs(d, options));
  }
  const ok = await write(f.widget, d.value, options);
  // A search box shows the place it picked ("Waterloo, ON, Canada"), not what was typed.
  const shown = f.widget.type === "combobox" || f.widget.type === "listbutton" ? currentValue(f.widget) : d.value;
  record(f, ok ? { status: "filled", value: shown, factId: d.factId } : needs(d, options, "did-not-stick"));
}

const sameValue = (a: string, b: string) => a.trim() === b.trim();

function needs(d: Decision, options?: string[], override?: "did-not-stick"): Partial<FieldReport> {
  const base: Partial<FieldReport> = { status: "needs-you", options: options?.length ? options : undefined };
  if (d.action === "ask") return { ...base, reason: override ?? d.reason, saveAs: d.saveAs };
  if (d.action === "fill") return { ...base, reason: override ?? "did-not-stick", factId: d.factId, saveAs: d.factId };
  return { ...base, reason: override ?? "unknown" };
}

function record(f: Field, r: Partial<FieldReport>) {
  reports.set(f.key, {
    key: f.key,
    label: f.label,
    required: f.required,
    kind: f.kind,
    options: f.options,
    ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)),
    status: r.status!,
  });
}

/** Waits until the page stops changing for a moment, or `maxMs` passes. */
async function settle(maxMs: number) {
  const quietFor = Math.min(500, maxMs);
  let last = Date.now();
  const obs = new MutationObserver(() => (last = Date.now()));
  obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  const start = Date.now();
  while (Date.now() - start < maxMs && Date.now() - last < quietFor) await sleep(50);
  while (Date.now() - start < maxMs && Date.now() - last < quietFor) await sleep(50);
  obs.disconnect();
}

type Step = { kind: "next"; button: HTMLElement } | { kind: "submit" | "needs-you" | "unclear-button" | "no-buttons" };

/** Presses Next only if nothing on the page could submit and every required question is answered. */
function nextStep(): Step {
  const buttons = [...document.querySelectorAll<HTMLElement>("button, input[type=submit], input[type=button], [role=button]")].filter(
    (b) => b.getClientRects().length > 0 && !b.closest("[aria-hidden=true]"),
  );
  const kinds = buttons.map((b) => ({
    b,
    kind: classifyButton({
      text: cleanText(b) || b.getAttribute("aria-label") || (b as HTMLInputElement).value || "",
      type: b.getAttribute("type") ?? (b.tagName === "BUTTON" && b.closest("form") ? "submit" : undefined),
    }),
  }));
  if (kinds.some((k) => k.kind === "submit")) return { kind: "submit" };
  const present = new Set(scan(document).map((f) => f.key));
  if ([...reports.values()].some((r) => r.status === "needs-you" && r.required && present.has(r.key))) return { kind: "needs-you" };
  const nexts = kinds.filter((k) => k.kind === "next");
  if (nexts.length === 1) return { kind: "next", button: nexts[0].b };
  return { kind: nexts.length ? "unclear-button" : "no-buttons" };
}

/** Enters your exact answer from the side panel. */
export async function answerField(key: string, value: string): Promise<FieldReport | undefined> {
  const f = scan(document).find((x) => x.key === key);
  if (!f) return undefined;
  const ok = await write(f.widget, value, f.options);
  record(f, ok ? { status: "answered", value } : { ...reports.get(key), status: "needs-you", reason: "did-not-stick" });
  return reports.get(key);
}

/** Scrolls to and highlights a field, so you can find it on the page. */
export function revealField(key: string) {
  const el = findByKey(document, key) as HTMLElement | null;
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  const target = (el.closest("li, fieldset, [class*=field i]") as HTMLElement) ?? el;
  target.style.outline = "3px solid #e8a33d";
  setTimeout(() => (target.style.outline = ""), 2500);
}
