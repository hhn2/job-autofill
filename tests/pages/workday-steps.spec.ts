import { expect, test } from "@playwright/test";
import { FAKE_FACTS, fill, openFixture } from "./harness";

const facts: Record<string, string> = { ...FAKE_FACTS, city: "Waterloo", province_state: "Ontario", country: "Canada" };

test("after you answer a page yourself and press Save and Continue, Fill on the next page isn't held back by the old page", async ({ page }) => {
  await openFixture(page, "workday-like.html");
  const { last_name: _, ...noLastName } = facts;
  const first = await fill(page, noLastName, {}, 600);
  expect(first.stoppedAt).toBe("needs-you");

  // You answer it on the page and move on yourself.
  await page.fill("#last", "Person");
  await page.click("#next");
  await expect(page.locator("[data-page='2']")).toBeVisible();

  const second = await fill(page, noLastName, {}, 600);
  expect(second.fields.map((f) => f.label)).not.toContain("Family Name*");
  expect(second.stoppedAt).toBe("submit");
});
