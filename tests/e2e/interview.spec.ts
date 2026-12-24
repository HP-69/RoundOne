import { expect, test } from "@playwright/test";
import { failOnPageErrors, introduceYourself, skipToReport, startInterview } from "./helpers";

test("a posting becomes an interview, a report, and targeted practice", async ({ page }) => {
  const expectNoErrors = failOnPageErrors(page);
  await startInterview(page, { mode: "typing" });
  const question = page.getByRole("heading", { level: 1 });
  await expect(question).toContainText("Payments Engineer role at Acme");
  await expect(page.getByRole("button", { name: "End interview" })).toBeDisabled();
  await introduceYourself(page);
  await expect(page.getByText("Foundations")).toBeVisible();
  await expect(question).toContainText("Kafka");

  await page.getByLabel("Your answer").fill("Sorry, what do you mean?");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(question).toContainText("put it another way");

  await page.getByLabel("Your answer").fill("I would look at it.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Follow-up 1")).toBeVisible();

  await skipToReport(page);
  await expect(page.getByRole("heading", { name: "Payments Engineer at Acme" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How deep your knowledge goes" })).toBeVisible();
  await expect(page.getByText("“Production experience with Kafka”")).toBeVisible();
  await expect(page.locator("mark")).toHaveText("I would look at it");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toMatch(/^verdict-.*\.md$/);

  await page.getByRole("button", { name: "Practise again" }).click();
  await expect(page.getByRole("heading", { name: "What this job needs" })).toBeVisible();

  await page.goto("/history");
  await expect(page.getByText("Payments Engineer at Acme")).toHaveCount(2);
  await page
    .getByRole("button", { name: /^Delete/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("Payments Engineer at Acme")).toHaveCount(1);
  expectNoErrors();
});

test("an answer survives a server failure and can be sent again", async ({ page }) => {
  await startInterview(page, { mode: "typing" });
  await introduceYourself(page);
  await page.route(
    "**/api/interview/turn",
    (route) => route.fulfill({ status: 502, json: { error: "The AI provider isn't responding." } }),
    { times: 1 },
  );
  await page.getByLabel("Your answer").fill("My careful answer");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't responding" })).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue("My careful answer");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Follow-up 1")).toBeVisible();
});

test("another browser cannot open someone's interview", async ({ page, browser }) => {
  await startInterview(page, { mode: "typing" });
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByRole("heading", { name: "We couldn't find that page." })).toBeVisible();
});

test("a resume file fills the form", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Upload resume file")
    .setInputFiles({ name: "cv.txt", mimeType: "text/plain", buffer: Buffer.from("Ran Kafka in production") });
  await expect(page.getByLabel("Your resume")).toHaveValue("Ran Kafka in production");
});

for (const path of ["/", "/history"]) {
  test(`${path} fits a phone screen`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
