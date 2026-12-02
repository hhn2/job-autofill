import { expect, test } from "@playwright/test";
import { answer, FAKE_FACTS, field, fill, openFixture, submits } from "./harness";

const facts = { ...FAKE_FACTS, over_18: "Yes" };

test("handles live widgets, the resume parser, follow-ups and a second page, then stops at submit", async ({ page }) => {
  await openFixture(page, "widgets.html");
  const report = await fill(page, facts, {}, 1500);

  // Resume first; the parser's wrong guess is corrected from your saved fact, its unknown guess is flagged.
  expect(field(report, "Resume/CV")).toMatchObject({ status: "uploaded" });
  expect(field(report, "First name")).toMatchObject({ status: "corrected", value: "Test", factId: "first_name" });
  expect(field(report, "Current company")).toMatchObject({ status: "corrected", value: "Acme" });
  expect(field(report, "Middle name")).toMatchObject({ status: "parsed", value: "Q" });

  // Something already there before you clicked Fill is left alone.
  expect(field(report, "Last name")).toMatchObject({ status: "kept", value: "Person-Smith" });
  await expect(page.locator("#last")).toHaveValue("Person-Smith");

  // Hidden bot-trap fields are never seen or filled.
  expect(report.fields.some((f) => f.label === "Website")).toBe(false);
  await expect(page.locator("#trap")).toHaveValue("");

  // Searchable dropdown, location search box, Yes/No buttons
  expect(field(report, "Are you legally authorized")).toMatchObject({ status: "filled", value: "No", factId: "authorized_us" });
  await expect(page.locator("#auth-value")).toHaveText("No");
  expect(field(report, "Location (City)")).toMatchObject({ status: "filled", value: "Waterloo, ON, Canada" });
  await expect(page.locator("#loc-value")).toHaveText("Waterloo, ON, Canada");
  expect(field(report, "Current location")).toMatchObject({ status: "filled", value: "Waterloo, ON, CAN" });
  await expect(page.locator("#lever-loc")).toHaveValue("Waterloo, ON, CAN");
  expect(field(report, "School")).toMatchObject({ status: "filled", value: "University of Waterloo" });
  await expect(page.locator("#school-value")).toHaveText("University of Waterloo");
  expect(field(report, "Phone")).toMatchObject({ status: "filled" });
  await expect(page.locator("#phone")).toHaveValue("5550100");
  expect(field(report, "Are you 18")).toMatchObject({ status: "filled", value: "Yes" });
  await expect(page.locator(".input-yesno button", { hasText: "Yes" })).toHaveAttribute("aria-pressed", "true");

  // The follow-up that appeared after answering sponsorship is found and asked.
  expect(field(report, "Will you require visa sponsorship")).toMatchObject({ status: "filled", value: "Yes" });
  expect(field(report, "What visa type")).toMatchObject({ status: "needs-you" });

  // Page 1 had only a Next button and nothing required was missing: it moved on, filled page 2, stopped at submit.
  expect(report.pagesAdvanced).toBe(1);
  expect(field(report, "Email")).toMatchObject({ status: "filled" });
  await expect(page.locator("#email")).toHaveValue("test.person@example.com");
  expect(report.stoppedAt).toBe("submit");
  expect(await submits(page)).toBe(0);
});

test("asks you to upload when no resume is saved, and keeps asking on every run", async ({ page }) => {
  await openFixture(page, "widgets.html#blocked");
  const report = await page.evaluate((facts) => (window as any).__autofill.fillPage({ facts, settleMs: 50 }), facts);
  expect(field(report, "Resume/CV")).toMatchObject({ status: "needs-you" });
});

test("stays on the page when a required question needs you, and enters your answer from the panel", async ({ page }) => {
  await openFixture(page, "widgets.html#blocked");
  const report = await fill(page, facts, {}, 300);

  expect(report.stoppedAt).toBe("needs-you");
  expect(report.pagesAdvanced).toBe(0);
  await expect(page.locator("#page2")).toBeHidden();

  const blocker = field(report, "Favourite internal tool");
  expect(blocker).toMatchObject({ status: "needs-you", required: true });
  const answered = await answer(page, blocker.key, "Retool");
  expect(answered).toMatchObject({ status: "answered", value: "Retool" });
  await expect(page.locator("#block")).toHaveValue("Retool");
});
