import { expect, test } from "@playwright/test";
import { field, fill, openFixture, submits } from "./harness";

test("fills an Ashby form with saved facts and leaves the rest to you", async ({ page }) => {
  await openFixture(page, "forms/ashby-style.html");
  const report = await fill(page);

  expect(field(report, "Resume")).toMatchObject({ status: "uploaded" });
  for (const [label, id, value] of [
    ["Full Name", "_systemfield_name", "Test Person"],
    ["Email", "_systemfield_email", "test.person@example.com"],
    ["LinkedIn Profile", "q-linkedin", "https://linkedin.com/in/test-person"],
  ]) {
    expect(field(report, label)).toMatchObject({ status: "filled", value });
    await expect(page.locator(`[id="${id}"]`)).toHaveValue(value);
  }
  expect(field(report, "Github Link")).toMatchObject({ status: "filled", value: "https://github.com/test-person" });
  expect(field(report, "School")).toMatchObject({ status: "filled", value: "University of Waterloo" });

  // Radio choices from saved facts
  expect(field(report, "What pronouns")).toMatchObject({ status: "filled", value: "Prefer not to say" });
  // Options are visa types (OPT, H1B, ...), not Yes/No, so a saved "Yes" fits none of them.
  expect(field(report, "Will you now or at any time in the future require sponsorship")).toMatchObject({ status: "needs-you", reason: "no-option" });

  // This saved copy has no page scripts, so Yes/No buttons can't change state.
  // The filler must notice the click didn't register rather than report it as filled.
  expect(field(report, "Are you authorized to work lawfully in the United States")).toMatchObject({ status: "needs-you", reason: "did-not-stick" });

  // Facts you haven't saved, and questions that are yours
  expect(field(report, "Graduation Date")).toMatchObject({ status: "needs-you", reason: "missing-fact", saveAs: "grad_date" });
  expect(field(report, "Gender")).toMatchObject({ status: "needs-you", reason: "missing-fact" });
  // The question's own label wins over nearby description text ("Input gender", race definitions).
  expect(report.fields.some((f) => /^Input gender|^Two or More/.test(f.label))).toBe(false);
  expect(field(report, "We work from our offices")).toMatchObject({ status: "needs-you", reason: "unknown" });
  expect(field(report, "How did you hear")).toMatchObject({ status: "needs-you", reason: "yours" });
  expect(field(report, "What are some AI specific technologies")).toMatchObject({ status: "needs-you", reason: "yours" });
  expect(field(report, "Why do you want to work at Acme")).toMatchObject({ status: "needs-you", reason: "yours" });

  // No filled answer came from a guess: every filled field names the saved fact it used.
  for (const f of report.fields.filter((f) => f.status === "filled")) expect(f.factId, f.label).toBeTruthy();

  expect(field(report, "Race")).toMatchObject({ status: "filled", factId: "race", value: "Decline to self-identify" });
  expect(report.fields.some((f) => /captcha|privacy policy/i.test(f.label))).toBe(false);

  expect(report.stoppedAt).toBe("submit");
  expect(await submits(page)).toBe(0);
});
