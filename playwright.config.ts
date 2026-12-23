import { defineConfig, devices } from "@playwright/test";
import { TEST_DATABASE_URL } from "./tests/testDatabase";

const PORT = 3210;

/** Runs the production build in demo mode, so it needs no API keys. Run `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "chrome",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        permissions: ["microphone"],
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
  ],
  webServer: {
    command: `npx prisma migrate deploy && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      LLM_PROVIDERS: "scripted",
      // Turns the voice option on. Deepgram itself is mocked in the browser.
      DEEPGRAM_API_KEY: "not-a-real-key",
      // The same for live calls: OpenAI is replaced by a second WebRTC peer in the page.
      OPENAI_API_KEY: "not-a-real-key",
    },
  },
});
