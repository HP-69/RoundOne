import { expect, type Page } from "@playwright/test";

export const POSTING = `We need:
- Production experience with Kafka
- Strong PostgreSQL skills
Nice to have:
- Kubernetes`;

const MODES = { live: "Live conversation", voice: "Recorded answers", typing: "Demo mode" };

/** Fills in the setup page and starts, which leads to the lobby. */
export async function setUpInterview(
  page: Page,
  options: { mode: keyof typeof MODES; jobDescription?: string; github?: string },
) {
  await page.goto("/");
  await page.getByLabel("Job title").fill("Payments Engineer");
  await page.getByLabel("Company").fill("Acme");
  await page.getByLabel("Job description").fill(options.jobDescription ?? POSTING);
  if (options.github) await page.getByLabel("GitHub profile").fill(options.github);
  await page.getByText("3 topics").click();
  await page.locator("label", { hasText: MODES[options.mode] }).click();
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByRole("heading", { name: "What this job needs" })).toBeVisible();
}

export async function startInterview(page: Page, options: { mode: "voice" | "typing"; jobDescription?: string }) {
  await setUpInterview(page, options);
  await page.getByText(options.mode === "voice" ? "By voice" : "By typing").click();
  // Speech synthesis has no voices in headless Chrome, so skip waiting for it.
  await page.getByLabel("Read questions aloud").uncheck();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("about yourself");
}

/** Fails the test on uncaught errors and on anything the content security policy blocks. */
export function failOnPageErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (/content security policy|hydrat/i.test(message.text())) problems.push(message.text());
  });
  return () => expect(problems).toEqual([]);
}

export async function skipToReport(page: Page) {
  while (!page.url().includes("/report/")) {
    const question = await page.getByRole("heading", { level: 1 }).textContent();
    await page.getByRole("button", { name: "Skip question" }).click();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(question!);
  }
}

export async function introduceYourself(page: Page) {
  await page.getByLabel("Your answer").fill("I have built payment systems for five years.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Topic 1 of 3")).toBeVisible();
}
