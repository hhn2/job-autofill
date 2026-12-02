export type FieldKind = "text" | "textarea" | "choice" | "checkbox" | "file";

export interface Question {
  label: string;
  kind: FieldKind;
  /** Visible option texts for choice fields (select, radio group, checkbox group). */
  options?: string[];
  required: boolean;
}

/** Saved facts: fact id -> value exactly as you entered it. */
export type Facts = Record<string, string>;

import { CATALOG, YEARS_OF_SKILL } from "./catalog";

export type Country = "ca" | "us";

export interface Context {
  /** Country of the job, when the page says so. Used only if a question names no country. */
  jobCountry?: Country;
}

export type AskReason =
  | "unknown" // no fact covers this question
  | "missing-fact" // a fact covers it, but you haven't saved it
  | "ambiguous" // more than one fact could answer it
  | "no-option" // your saved answer doesn't clearly match any option
  | "yours" // always your call: essays, salary, how you heard, cover letters
  | "other-file"; // a file upload that isn't your resume

export type Decision =
  | { action: "fill"; factId: string; value: string }
  | { action: "ask"; reason: AskReason; saveAs?: string; candidates?: string[] }
  | { action: "leave"; reason: "consent" }
  | { action: "resume" };

export function normalize(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[*✱]/g, " ")
    .replace(/\(\s*(required|optional)\s*\)/g, " ")
    .replace(/[^a-z0-9+#./' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Attestations, consents and signatures are always yours to give. */
const CONSENT = /\b(certify|attest|acknowledge?(ment)?|consent|i agree|agree to|i understand|signature|sign here|e-?sign|privacy (policy|notice)|terms (of|and) |i confirm|i declare)\b/;

const CANADA = /canad/;
const US = /united states|\bu\.s\.?a?\b|\busa\b|\bthe us\b|america|h-?1b|green card/;

function isCountryPair(a: string, b: string): boolean {
  return a.replace(/_ca$/, "_us") === b || b.replace(/_ca$/, "_us") === a;
}

/** The one country a label names, if exactly one. */
function countryOf(label: string): Country | undefined {
  const ca = CANADA.test(label);
  const us = US.test(label);
  return ca === us ? undefined : ca ? "ca" : "us";
}

/** Phrases that point at some country without naming it, so the job's country is not a safe guess. */
function mentionsAnyCountry(label: string): boolean {
  return (CANADA.test(label) && US.test(label)) || /\bcountry\b|this location|that location/.test(label);
}

/** Answers that only make sense next to another question, so saving them would be reused wrongly. */
const FOLLOW_UP = /\babove\b|previous question|^if (yes|so|no|other|applicable)\b|please (specify|provide)|^specify\b/;

/** "End date year" could be school or work: asked, never saved. */
const CONTEXTLESS_DATE = /^((start|end) date )?(day|month|year|date)$|^(start|end) (date )?(day|month|year)$/;

/** Links, email and phone are asked for by short field names ("GitHub URL"); a long label mentioning them is a question. */
const SHORT_LABEL_FACTS = new Set(["linkedin", "github", "website", "email", "phone"]);

const RESUME = /\b(resume|résumé|cv|curriculum vitae)\b/;

/** Never answered from saved facts, even if you saved something similar. */
const YOURS = /\b(why|salary|compensation|pay (expectation|range)|desired (pay|rate|wage)|expected (pay|rate|wage)|hourly rate|hear about|how did you (find|learn)|referr(al|ed)|who referred|cover letter|tell us|describe|explain|share|list (any|your|some|the)|walk us through|give (us )?an example)\b/;

export function decide(question: Question, facts: Facts, context: Context = {}): Decision {
  const label = normalize(question.label);
  if (question.kind === "file") {
    return RESUME.test(label) && !/cover/.test(label) ? { action: "resume" } : { action: "ask", reason: "other-file" };
  }
  if (CONSENT.test(label)) return { action: "leave", reason: "consent" };
  if (YOURS.test(label) || FOLLOW_UP.test(label)) return { action: "ask", reason: "yours" };
  if (CONTEXTLESS_DATE.test(label)) return { action: "ask", reason: "unknown" };
  if (facts[`q:${label}`]?.trim()) return fillFrom(`q:${label}`, question, facts);
  const skill = YEARS_OF_SKILL.exec(label)?.[1];
  if (skill) return fillFrom(`years:${skill.trim()}`, question, facts);
  const words = label.split(" ").length;
  const matches = CATALOG.filter(
    (f) => f.match.test(label) && !f.except?.test(label) && (!SHORT_LABEL_FACTS.has(f.id) || words <= 7),
  );
  if (matches.length === 0) {
    // Long-form answers are essays: you write them, and they are never saved or reused.
    if (question.kind === "textarea") return { action: "ask", reason: "yours" };
    return { action: "ask", reason: "unknown", saveAs: `q:${label}` };
  }
  if (matches.length === 2 && isCountryPair(matches[0].id, matches[1].id)) {
    const country = countryOf(label) ?? (mentionsAnyCountry(label) ? undefined : context.jobCountry);
    const chosen = matches.find((m) => m.id.endsWith(`_${country}`));
    if (chosen) return fillFrom(chosen.id, question, facts);
  }
  if (matches.length > 1) return { action: "ask", reason: "ambiguous", candidates: matches.map((f) => f.id) };
  return fillFrom(matches[0].id, question, facts);
}

function fillFrom(factId: string, question: Question, facts: Facts): Decision {
  const value = facts[factId]?.trim();
  if (!value) return { action: "ask", reason: "missing-fact", saveAs: factId };
  if (question.kind !== "choice") return { action: "fill", factId, value };
  const option = pickOption(value, question.options ?? []);
  if (option === undefined) return { action: "ask", reason: "no-option", candidates: [factId] };
  return { action: "fill", factId, value: option };
}

const DECLINES = /prefer not|decline|(don't|do not) (wish|want|care)|not (to )?(answer|disclose|say|identify|specify)|rather not|choose not/;

/** The single option that means your saved answer, or undefined. Never a best guess. */
export function pickOption(saved: string, options: string[]): string | undefined {
  const want = normalize(saved);
  const only = (found: string[]) => (found.length === 1 ? found[0] : undefined);

  const exact = only(options.filter((o) => normalize(o) === want));
  if (exact !== undefined) return exact;
  if (DECLINES.test(want)) return only(options.filter((o) => DECLINES.test(normalize(o))));
  if (want === "yes" || want === "no") {
    return only(options.filter((o) => normalize(o).split(/[ ,.;:-]/)[0] === want));
  }
  return undefined;
}
