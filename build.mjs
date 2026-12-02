import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
rmSync("dist-trial", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
const common = { bundle: true, target: "chrome120", format: "iife", logLevel: "warning" };

await build({
  ...common,
  entryPoints: {
    content: "src/extension/content.ts",
    background: "src/extension/background.ts",
    sidepanel: "src/extension/sidepanel.ts",
    facts: "src/extension/facts-page.ts",
  },
  outdir: "dist",
});
cpSync("src/extension/static", "dist", { recursive: true });

// Trial build for automated live checks only: same code, pre-allowed on every site so no
// permission prompt is needed. Never load this one into your own Chrome.
cpSync("dist", "dist-trial", { recursive: true });
const manifest = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
manifest.host_permissions = ["<all_urls>"];
writeFileSync("dist-trial/manifest.json", JSON.stringify(manifest, null, 2));

// Test-only bundle: exposes the page filler as window.__autofill for Playwright.
await build({ ...common, entryPoints: ["src/page/test-entry.ts"], outfile: "dist-test/page.js" });
console.log("built dist/ and dist-test/");
