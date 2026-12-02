import { expect, test } from "@playwright/test";
import { field, fill, openFixture, submits } from "./harness";

test("fills a Greenhouse form's text fields and resume, and leaves the rest to you", async ({ page }) => {
  await openFixture(page, "forms/greenhouse-style.html");
  const report = await fill(page);

  expect(field(report, "Resume/CV")).toMatchObject({ status: "uploaded" });
  expect(await page.locator("#resume").evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toBe("test-resume.pdf");

  for (const [label, id, value] of [
    ["First Name", "first_name", "Test"],
    ["Last Name", "last_name", "Person"],
    ["Email", "email", "test.person@example.com"],
    ["Phone", "phone", "555-0100"],
    ["LinkedIn Profile", "question_1", "https://linkedin.com/in/test-person"],
  ]) {
    expect(field(report, label)).toMatchObject({ status: "filled", value });
    await expect(page.locator(`[id="${id}"]`)).toHaveValue(value);
  }

  // Dropdowns in this saved copy can't open (no page scripts): they must be left for you, empty.
  expect(field(report, "Are you legally authorized")).toMatchObject({ status: "needs-you" });
  await expect(page.locator("#question_2")).toHaveValue("");
  // The phone country picker's always-present option list must not be mistaken for this dropdown's options.
  expect(field(report, "Country").options ?? []).not.toContain("Canada +1");

  // Follow-ups and context-free dates are asked, and never offered for saving.
  for (const f of report.fields.filter((f) => /^If you answered|^End date/.test(f.label))) {
    expect(f, f.label).toMatchObject({ status: "needs-you" });
    expect(f.saveAs, f.label).toBeUndefined();
  }

  expect(field(report, "By checking this box, I consent")).toMatchObject({ status: "left" });
  await expect(page.locator("#gdpr_consent_1")).not.toBeChecked();
  expect(report.stoppedAt).toBe("submit");
  expect(await submits(page)).toBe(0);
});
