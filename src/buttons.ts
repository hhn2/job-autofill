export type ButtonKind = "next" | "submit" | "unclear";

export interface ButtonInfo {
  /** Visible text, or aria-label when there is no text. */
  text: string;
  /** The button's type attribute. "submit" sends the form, so it is never pressed. */
  type?: string;
}

const SUBMIT = /\b(submit|apply|send|finish|complete|review)\b/;
const NEXT = /^(next( step| page)?|continue|save (and|&) continue)$/;

/**
 * Decides whether a button may be pressed. Anything that could send the
 * application is "submit"; anything not clearly "next" is "unclear". Only
 * "next" is ever pressed.
 */
export function classifyButton({ text, type }: ButtonInfo): ButtonKind {
  const t = text
    .toLowerCase()
    .replace(/[^a-z& ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (type === "submit" || SUBMIT.test(t)) return "submit";
  return NEXT.test(t) ? "next" : "unclear";
}
