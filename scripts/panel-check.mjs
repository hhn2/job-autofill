// Manual check of the extension UI with a FAKE profile: fills a live form through the real
// side panel (opened as a tab), answers one question from the panel, and screenshots both pages.
// Never uploads a resume and never submits.  Usage: node scripts/panel-check.mjs <application-url>
import { chromium } from "@playwright/test";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const url = process.argv[2];
const out = "test-results/panel";
mkdirSync(out, { recursive: true });
const ext = resolve("dist-trial");
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "autofill-panel-")), {
  channel: "chromium",
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
const id = new URL(worker.url()).host;

// My facts: import the fake starter, save, screenshot.
const facts = await ctx.newPage();
await facts.setViewportSize({ width: 900, height: 1000 });
await facts.goto(`chrome-extension://${id}/facts.html`);
await facts.setInputFiles("#import-file", resolve("tests/fixtures/fake-starter-facts.json"));
await facts.waitForTimeout(200);
await facts.click("#save");
await facts.waitForTimeout(200);
await facts.screenshot({ path: `${out}/facts.png`, fullPage: true });
console.log("facts page:", await facts.locator("#saved").textContent());

// The form, then the panel pointed at it.
const form = await ctx.newPage();
await form.goto(url, { waitUntil: "networkidle" });
const tabId = await worker.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(u.split("?")[0]))?.id, url);
const panel = await ctx.newPage();
await panel.setViewportSize({ width: 420, height: 1400 });
await panel.goto(`chrome-extension://${id}/sidepanel.html?tab=${tabId}`);
await panel.click("#fill");
await panel.waitForSelector("#summary h2", { timeout: 90000 });
console.log("status:", await panel.locator("#status").innerText());
await panel.screenshot({ path: `${out}/panel-after-fill.png`, fullPage: true });

// Answer the first free-text question from the panel.
const card = panel.locator("#needs .card").filter({ has: panel.locator("input[type=text]") }).first();
const q = await card.locator(".q").innerText();
await card.locator("input[type=text]").fill("Test answer");
await card.getByRole("button", { name: "Enter" }).click();
await panel.waitForTimeout(800);
console.log(`answered "${q}" ->`, (await panel.locator("#summary").innerText()).includes("Test answer") ? "shown under Answered by you" : "NOT shown");
await panel.screenshot({ path: `${out}/panel-after-answer.png`, fullPage: true });
await ctx.close();
