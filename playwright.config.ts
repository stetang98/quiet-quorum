import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  timeout: 20000,
  workers: 2,
  use: { baseURL: "http://127.0.0.1:47886", channel: "chrome", trace: "off" },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 47886 --strictPort",
    url: "http://127.0.0.1:47886",
    reuseExistingServer: true,
  },
});
