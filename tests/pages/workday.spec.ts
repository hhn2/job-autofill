import { expect, test } from "@playwright/test";
import { FAKE_FACTS, field, fill, openFixture } from "./harness";

const facts = { ...FAKE_FACTS, city: "Waterloo", province_state: "Ontario", country: "Canada" };
const submitted = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__workday.submitted as number);

test("fills a Workday-style application across pages and stops at the review page's Submit", async ({ page }) => {
  await openFixture(page, "workday-like.html");
  const report = await fill(page, facts, {}, 600);

  // Page 1: dropdown buttons whose options open far away at the end of the page
  expect(field(report, "Given Name")).toMatchObject({ status: "filled", value: "Test" });
  expect(field(report, "Country")).toMatchObject({ status: "filled", value: "Canada", factId: "country" });
  await expect(page.locator("#country")).toHaveText("Canada");
  expect(field(report, "City")).toMatchObject({ status: "filled", value: "Waterloo" });
  expect(field(report, "State/Province")).toMatchObject({ status: "filled", value: "Ontario" });
  await expect(page.locator("#region")).toHaveText("Ontario");
  expect(field(report, "Phone Extension")).toMatchObject({ status: "needs-you" });
  expect(field(report, "How Did You Hear")).toMatchObject({ status: "needs-you", reason: "yours", options: ["Job Board", "Referral", "University"] });
  await expect(page.locator("#source")).toHaveText("Select One");

  // Page 2: search boxes that only search on Enter, and show the pick as a pill
  expect(field(report, "School or University")).toMatchObject({ status: "filled", value: "University of Waterloo" });
  await expect(page.locator("[data-page='2'] .pills").first()).toHaveText("University of Waterloo");
  expect(field(report, "Job Title")).toMatchObject({ status: "needs-you", reason: "unknown" });

  // Moved through "Save and Continue" twice, then stopped at the review page's Submit.
  expect(report.pagesAdvanced).toBe(2);
  expect(report.stoppedAt).toBe("submit");
  await expect(page.locator("#submit")).toBeVisible();
  expect(await submitted(page)).toBe(0);
});

test("stops, without pressing again, when the site refuses to move to the next page", async ({ page }) => {
  await openFixture(page, "workday-like.html#strict");
  const report = await fill(page, facts, {}, 600);

  expect(report.stoppedAt).toBe("next-blocked");
  expect(report.pagesAdvanced).toBe(0);
  await expect(page.locator("#error")).toHaveText(/Errors found/);
  await expect(page.locator("[data-page='1']")).toBeVisible();
  expect(await submitted(page)).toBe(0);
});
