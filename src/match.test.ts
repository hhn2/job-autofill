import { describe, expect, it } from "vitest";
import { decide } from "./match";

const facts = { email: "test.person@example.com" };

describe("decide", () => {
  it("fills a text question from the matching saved fact", () => {
    expect(decide({ label: "Email*", kind: "text", required: true }, facts)).toEqual({
      action: "fill",
      factId: "email",
      value: "test.person@example.com",
    });
  });

  it("asks you about a question it has no fact for, and offers to save the answer", () => {
    expect(decide({ label: "Favourite colour", kind: "text", required: false }, facts)).toEqual({
      action: "ask",
      reason: "unknown",
      saveAs: "q:favourite colour",
    });
  });

  it("asks you when it recognizes the question but you haven't saved that fact", () => {
    expect(decide({ label: "Phone", kind: "text", required: true }, facts)).toEqual({
      action: "ask",
      reason: "missing-fact",
      saveAs: "phone",
    });
  });

  it.each([
    "I certify that I am legally authorized to work and that this information is true",
    "I agree to the Privacy Policy",
    "I consent to receive text messages",
    "Acknowledgement",
    "Signature",
  ])("never touches a consent or certification box: %s", (label) => {
    expect(decide({ label, kind: "checkbox", required: true }, facts)).toEqual({ action: "leave", reason: "consent" });
  });

  it.each([
    ["Why do you want to work at Acme?", "textarea"],
    ["What are your salary expectations?", "text"],
    ["Desired compensation", "text"],
    ["How did you hear about us?", "choice"],
    ["Were you referred by a current employee?", "choice"],
    ["Cover letter", "textarea"],
    ["Additional information", "textarea"],
  ] as const)("leaves %s for you to answer, with nothing saved", (label, kind) => {
    expect(decide({ label, kind, required: false, options: kind === "choice" ? ["LinkedIn", "Other"] : undefined }, facts)).toEqual({
      action: "ask",
      reason: "yours",
    });
  });

  it("uploads your resume to a resume field, and asks about any other upload", () => {
    expect(decide({ label: "Resume/CV", kind: "file", required: true }, facts)).toEqual({ action: "resume" });
    expect(decide({ label: "Transcript", kind: "file", required: false }, facts)).toEqual({ action: "ask", reason: "other-file" });
  });

  describe("choosing an option", () => {
    const choice = (label: string, options: string[], saved: Record<string, string>) =>
      decide({ label, kind: "choice", options, required: true }, saved);

    it("picks the option that equals your saved answer", () => {
      expect(choice("Are you 18 years or older?", ["Yes", "No"], { over_18: "Yes" })).toEqual({
        action: "fill", factId: "over_18", value: "Yes",
      });
    });

    it("picks the one option that starts with your yes/no answer", () => {
      expect(
        choice("Are you willing to relocate?", ["Yes, I am willing to relocate", "No, I am not"], { relocate: "No" }),
      ).toEqual({ action: "fill", factId: "relocate", value: "No, I am not" });
    });

    it("treats every wording of declining as the same answer", () => {
      expect(
        choice("Gender", ["Male", "Female", "Non-binary", "I don't wish to answer"], { gender: "Prefer not to say" }),
      ).toEqual({ action: "fill", factId: "gender", value: "I don't wish to answer" });
      expect(
        choice("Veteran Status", ["I am a protected veteran", "I am not a protected veteran", "Decline to self-identify"], { veteran: "prefer not to say" }),
      ).toEqual({ action: "fill", factId: "veteran", value: "Decline to self-identify" });
    });

    it("asks you instead of guessing when no single option fits", () => {
      expect(choice("Gender", ["Man", "Woman", "Decline"], { gender: "Female" })).toEqual({
        action: "ask", reason: "no-option", candidates: ["gender"],
      });
    });
  });

  it("reads labels with accents", () => {
    expect(decide({ label: "Résumé", kind: "file", required: true }, facts)).toEqual({ action: "resume" });
  });

  describe("country-specific eligibility", () => {
    const saved = { authorized_ca: "Yes", authorized_us: "No", sponsorship_ca: "No", sponsorship_us: "Yes" };
    const yesNo = ["Yes", "No"];

    it("uses the country named in the question", () => {
      expect(decide({ label: "Are you legally authorized to work in Canada?", kind: "choice", options: yesNo, required: true }, saved))
        .toEqual({ action: "fill", factId: "authorized_ca", value: "Yes" });
      expect(decide({ label: "Are you legally authorized to work in the United States?", kind: "choice", options: yesNo, required: true }, saved))
        .toEqual({ action: "fill", factId: "authorized_us", value: "No" });
    });

    it("treats an H-1B mention as the US", () => {
      expect(decide({ label: "Will you now or in the future require sponsorship for employment visa status (e.g., H-1B)?", kind: "choice", options: yesNo, required: true }, saved))
        .toEqual({ action: "fill", factId: "sponsorship_us", value: "Yes" });
    });

    it("falls back to the job's country when the question names none", () => {
      expect(decide({ label: "Will you require visa sponsorship?", kind: "choice", options: yesNo, required: true }, saved, { jobCountry: "ca" }))
        .toEqual({ action: "fill", factId: "sponsorship_ca", value: "No" });
    });

    it("asks you when it can't tell which country is meant", () => {
      expect(decide({ label: "Are you authorized to work in the country where this job is located?", kind: "choice", options: yesNo, required: true }, saved))
        .toEqual({ action: "ask", reason: "ambiguous", candidates: ["authorized_ca", "authorized_us"] });
      expect(decide({ label: "Are you authorized to work in Canada and the US?", kind: "choice", options: yesNo, required: true }, saved))
        .toEqual({ action: "ask", reason: "ambiguous", candidates: ["authorized_ca", "authorized_us"] });
    });
  });

  it("reuses an answer you saved for the same question last time", () => {
    const saved = { "q:are you open to hybrid work 3 days a week": "Yes" };
    expect(decide({ label: "Are you open to hybrid work 3 days a week?*", kind: "choice", options: ["Yes", "No"], required: true }, saved))
      .toEqual({ action: "fill", factId: "q:are you open to hybrid work 3 days a week", value: "Yes" });
  });

  it("answers years of experience per skill, from what you saved for that skill", () => {
    const q = { label: "How many years of experience do you have with Python?", kind: "text", required: true } as const;
    expect(decide(q, { "years:python": "2" })).toEqual({ action: "fill", factId: "years:python", value: "2" });
    expect(decide(q, {})).toEqual({ action: "ask", reason: "missing-fact", saveAs: "years:python" });
  });

  it.each([
    'If you answered "Yes" to the above question, please provide additional information here:',
    "If yes, please explain",
    "If other, please specify",
    "Please specify",
  ])("never offers to save an answer to a follow-up that depends on another question: %s", (label) => {
    expect(decide({ label, kind: "text", required: false }, facts)).toEqual({ action: "ask", reason: "yours" });
  });

  it.each(["End date month*", "End date year*", "Start date year", "Month", "Year"])(
    "asks about a date with no context, without offering to save it: %s",
    (label) => {
      expect(decide({ label, kind: "text", required: true }, facts)).toEqual({ action: "ask", reason: "unknown" });
    },
  );

  it.each([
    "Share 2–3 of your open-source contributions with links (GitHub PRs, issues, or projects you maintain)",
    "List any projects you're proud of",
  ])("treats a long question that mentions a fact as yours, not as that fact: %s", (label) => {
    expect(decide({ label, kind: "text", required: false }, { github: "https://github.com/x" })).toEqual({ action: "ask", reason: "yours" });
  });

  it("doesn't put your email into a question that merely mentions email", () => {
    expect(decide({ label: "Would you like to receive emails about future job openings at our company?", kind: "text", required: false }, facts))
      .toMatchObject({ action: "ask" });
  });
});

