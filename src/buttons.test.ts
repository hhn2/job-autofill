import { describe, expect, it } from "vitest";
import { classifyButton } from "./buttons";

describe("classifyButton", () => {
  it.each(["Next", "Continue", "Next step", "Save and continue", "Continue →"])("treats %s as moving to the next page", (text) => {
    expect(classifyButton({ text })).toBe("next");
  });

  it.each([
    "Submit application",
    "Submit",
    "Apply",
    "Apply now",
    "Send application",
    "Finish",
    "Complete application",
    "Review and submit",
    "Continue to submit",
    "Submit & continue",
  ])("treats %s as a final submit, which it never presses", (text) => {
    expect(classifyButton({ text })).toBe("submit");
  });

  it("treats any form-submitting button as a submit, even one labelled Next", () => {
    expect(classifyButton({ text: "Next", type: "submit" })).toBe("submit");
  });

  it.each(["Save", "Done", "", "→", "Go"])("treats unclear text %j as unclear", (text) => {
    expect(classifyButton({ text })).toBe("unclear");
  });
});
