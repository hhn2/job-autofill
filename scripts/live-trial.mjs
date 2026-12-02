// Live trial: loads the built extension in a throwaway Chrome profile, fills a real form
// with a FAKE profile, never uploads a resume, never submits. Usage:
//   node scripts/live-trial.mjs <application-url> [screenshot-dir]
import { chromium } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [url, shots = "test-results/live"] = process.argv.slice(2);
const FAKE = {
  first_name: "Test", last_name: "Person", full_name: "Test Person", email: "test.person@example.com",
  phone: "555-0100", location: "Waterloo, ON", linkedin: "https://linkedin.com/in/test-person",
  github: "https://github.com/test-person", school: "University of Waterloo", authorized_us: "No",
  sponsorship_us: "Yes", city: "Waterloo", province_state: "Ontario", race: "Prefer not to say", veteran: "Prefer not to say", disability: "Prefer not to say",
  gender: "Prefer not to say", country: "Canada",
};
const ext = resolve("dist-trial");
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "autofill-trial-")), {
  channel: "chromium",
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--disable-features=DisableLoadExtensionCommandLineSwitch"],
  viewport: { width: 1200, height: 900 },
});
let [worker] = ctx.serviceWorkers();
worker ??= await ctx.waitForEvent("serviceworker", { timeout: 15000 });
console.log("extension loaded:", worker.url());

const page = await ctx.newPage();
let submitted = false;
page.on("request", (r) => { const path = new URL(r.url()).pathname; if (r.method() === "POST" && /apply|application|submit/i.test(path) && !/parse|resume|track|analytics|log|cdn-cgi|challenge/i.test(path)) { submitted = true; console.log("POST seen:", r.url()); } });
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
await page.bringToFront();
// Optional: press a button that opens the form, e.g. START="I'm interested" (never a submit button).
if (process.env.START) {
  await page.getByRole("link", { name: process.env.START }).or(page.getByRole("button", { name: process.env.START })).first().click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(3000);
}

const res = await worker.evaluate(async ({ facts, url }) => {
  const [tab] = (await chrome.tabs.query({})).filter((t) => /^https?:/.test(t.url ?? "")).slice(-1);
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
  return chrome.tabs.sendMessage(tab.id, { type: "fill", facts });
}, { facts: FAKE, url });
const r = res.report;
console.log("stoppedAt:", r.stoppedAt, "| jobCountry:", r.jobCountry);
for (const f of r.fields) console.log(`  ${f.status.padEnd(9)} ${(f.reason ?? "").padEnd(13)} ${f.label.slice(0, 70)}${f.value ? "  =  " + f.value : ""}`);
await page.screenshot({ path: `${shots}/${new URL(url).hostname}.png`, fullPage: true });
console.log("submitted anything:", submitted);
await ctx.close();
