import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import type { PageReport, FieldReport } from "../../src/page/report";

/** A made-up profile: tests never use real personal data. */
export const FAKE_FACTS: Record<string, string> = {
  first_name: "Test",
  last_name: "Person",
  full_name: "Test Person",
  email: "test.person@example.com",
  phone: "555-0100",
  location: "Waterloo, ON",
  current_company: "Acme",
  linkedin: "https://linkedin.com/in/test-person",
  github: "https://github.com/test-person",
  website: "https://example.com",
  school: "University of Waterloo",
  degree: "Bachelor's Degree",
  grad_year: "2028",
  grad_month: "April",
  authorized_us: "No",
  sponsorship_us: "Yes",
  pronouns: "Prefer not to say",
  race: "Prefer not to say",
};

const bundle = readFileSync(resolve("dist-test/page.js"), "utf8");

export async function openFixture(page: Page, file: string) {
  await page.goto("file://" + resolve("tests/fixtures", file));
  // Record any attempt to send the form; the filler must never cause one.
  await page.evaluate(() => {
    (window as any).__submits = 0;
    document.addEventListener("submit", (e) => { (window as any).__submits++; e.preventDefault(); }, true);
  });
  await page.addScriptTag({ content: bundle });
}

export async function fill(page: Page, facts = FAKE_FACTS, context = {}, settleMs = 50): Promise<PageReport> {
  return page.evaluate(
    ([facts, context, settleMs]) =>
      (window as any).__autofill.fillPage({
        facts,
        context,
        resume: { name: "test-resume.pdf", type: "application/pdf", base64: btoa("%PDF-1.4 fake") },
        settleMs,
      }),
    [facts, context, settleMs] as const,
  );
}

export function field(report: PageReport, labelStart: string): FieldReport {
  const found = report.fields.filter((f) => f.label.toLowerCase().startsWith(labelStart.toLowerCase()));
  if (found.length !== 1) throw new Error(`expected one field starting "${labelStart}", got ${found.length}: ${report.fields.map((f) => f.label).join(" | ")}`);
  return found[0];
}

export const answer = (page: Page, key: string, value: string) =>
  page.evaluate(([key, value]) => (window as any).__autofill.answerField(key, value), [key, value] as const);

export const submits = (page: Page) => page.evaluate(() => (window as any).__submits as number);
