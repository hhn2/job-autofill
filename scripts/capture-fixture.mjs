// Saves a static copy of a public application form for local study (git-ignored: these are other companies' pages).
// Usage: node scripts/capture-fixture.mjs <url> <name>
// Scripts, styles and tracking are stripped; the copy is plain HTML.
import { chromium } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";

const [url, name] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector("input[type=file], input[type=email]", { timeout: 30000 });
const html = await page.evaluate(() => {
  const doc = document.documentElement.cloneNode(true);
  doc.querySelectorAll("script, noscript, link, iframe, style, svg, img, video, meta[http-equiv]").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name) || a.name === "style" || a.name === "srcset") el.removeAttribute(a.name);
  });
  return "<!doctype html>\n" + doc.outerHTML;
});
mkdirSync("tests/fixtures/captured", { recursive: true });
writeFileSync(`tests/fixtures/captured/${name}.html`, html);
console.log(name, html.length, "bytes");
await browser.close();
