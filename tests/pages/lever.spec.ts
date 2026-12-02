import { expect, test } from "@playwright/test";
import { field, fill, openFixture, submits } from "./harness";

test("fills a Lever form with saved facts and leaves the rest to you", async ({ page }) => {
  await openFixture(page, "forms/lever-style.html");
  const report = await fill(page);

  // Resume
  expect(field(report, "Resume/CV")).toMatchObject({ status: "uploaded" });
  expect(await page.locator("#resume-upload-input").evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toBe("test-resume.pdf");

  // Saved facts, typed into text boxes
  for (const [label, name, value] of [
    ["Full name", "name", "Test Person"],
    ["Email", "email", "test.person@example.com"],
    ["Phone", "phone", "555-0100"],
    ["Current company", "org", "Acme"],
    ["LinkedIn URL", "urls[LinkedIn]", "https://linkedin.com/in/test-person"],
    ["GitHub URL", "urls[GitHub]", "https://github.com/test-person"],
    ["Portfolio URL", "urls[Portfolio]", "https://example.com"],
  ]) {
    expect(field(report, label)).toMatchObject({ status: "filled", value });
    await expect(page.locator(`[name="${name}"]`)).toHaveValue(value);
  }

  // Lever only accepts a location picked from its suggestions, which can't load in a saved copy:
  // it's left for you, empty, rather than typed and silently cleared.
  expect(field(report, "Current location")).toMatchObject({ status: "needs-you", reason: "did-not-stick" });
  await expect(page.locator('[name="location"]')).toHaveValue("");

  // Saved facts, chosen from radios and dropdowns
  expect(field(report, "Will you now or in the future require sponsorship")).toMatchObject({ status: "filled", value: "Yes" });
  expect(field(report, "Which university")).toMatchObject({ status: "filled", value: "University of Waterloo" });
  expect(field(report, "Please include your intended graduation year")).toMatchObject({ status: "filled", value: "2028" });
  expect(field(report, "Please include your intended graduation month")).toMatchObject({ status: "filled", value: "April" });
  await expect(page.locator('input[type=radio][name="cards[c3][field1]"][value="Yes"]')).toBeChecked();
  await expect(page.locator('select[name="cards[c4][field0]"]')).toHaveValue("University of Waterloo");

  // Left for you
  expect(field(report, "Are you legally authorized")).toMatchObject({ status: "needs-you", reason: "ambiguous" });
  expect(field(report, "Preferred Name")).toMatchObject({ status: "needs-you", reason: "missing-fact", saveAs: "preferred_name" });
  expect(field(report, "Name Pronunciation")).toMatchObject({ status: "needs-you", reason: "unknown" });
  expect(field(report, "Language Skill")).toMatchObject({ status: "needs-you", reason: "unknown" });
  expect(field(report, "Please tell us how you heard")).toMatchObject({ status: "needs-you", reason: "yours" });
  expect(field(report, "Additional information")).toMatchObject({ status: "needs-you", reason: "yours" });
  await expect(page.locator('input[type=radio][name="cards[c3][field0]"]:checked')).toHaveCount(0);

  // Never touched
  expect(field(report, "As part of our interview process")).toMatchObject({ status: "left" });
  expect(field(report, "Acme has my consent")).toMatchObject({ status: "left" });
  await expect(page.locator('input[type=checkbox][name="consent[marketing]"]')).not.toBeChecked();
  await expect(page.locator('input[type=radio][name^="cards[c8]"]:checked')).toHaveCount(0);

  // Never submitted, and stopped at the submit button
  expect(report.stoppedAt).toBe("submit");
  expect(await submits(page)).toBe(0);
});
