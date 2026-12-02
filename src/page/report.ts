import type { AskReason } from "../match";

export type FieldStatus =
  | "filled" // entered from your saved facts
  | "corrected" // the site's resume parser got it wrong; replaced with your saved fact
  | "parsed" // the site filled it from your resume and no saved fact covers it: check it
  | "kept" // it already had a value before you clicked Fill; left alone
  | "uploaded" // your resume
  | "answered" // you answered it from the side panel
  | "needs-you" // waiting for your answer
  | "left"; // consent, certification or signature: never touched

export type NeedsReason = AskReason | "did-not-stick";

export interface FieldReport {
  key: string;
  label: string;
  required: boolean;
  status: FieldStatus;
  value?: string;
  factId?: string;
  reason?: NeedsReason | "consent";
  /** Fact id to save your answer under, when "Save for next time" makes sense. */
  saveAs?: string;
  /** Choices the field offers, so the panel can show a picker. */
  options?: string[];
  kind: "text" | "textarea" | "choice" | "checkbox" | "file";
}

export interface PageReport {
  fields: FieldReport[];
  /** Why filling stopped. It never presses submit. */
  stoppedAt: "submit" | "needs-you" | "next-blocked" | "unclear-button" | "no-buttons" | "page-limit";
  pagesAdvanced: number;
  jobCountry?: "ca" | "us";
}
