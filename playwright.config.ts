import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/pages",
  use: { channel: "chrome", headless: true },
  reporter: "list",
});
