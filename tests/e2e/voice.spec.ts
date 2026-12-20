import { expect, test, type Page } from "@playwright/test";
import { failOnPageErrors, startInterview } from "./helpers";

type Word = { word: string; start: number; end: number };

/** Stands in for Deepgram at the network edge; the SDK, audio worklet and microphone path are real. */
async function mockDeepgram(page: Page, options: { dropAfterChunks?: number } = {}) {
  const seen = { url: "", audioChunks: 0 };
  await page.route("**/api/deepgram/token", (route) => route.fulfill({ json: { accessToken: "test" } }));
  await page.routeWebSocket(/api\.deepgram\.com/, (socket) => {
    seen.url = socket.url();
    let chunks = 0;
    const say = (transcript: string, final: boolean, words: Word[] = []) =>
      socket.send(
        JSON.stringify({
          type: "Results",
          is_final: final,
          speech_final: final,
          channel: { alternatives: [{ transcript, words }] },
        }),
      );
    socket.onMessage((message) => {
      if (typeof message === "string") {
        if (!message.includes("CloseStream")) return;
        say("and then measure it.", true, [{ word: "it", start: 5, end: 6 }]);
        setTimeout(() => socket.close({ code: 1000 }), 50);
        return;
      }
      seen.audioChunks++;
      chunks++;
      if (chunks === 2) say("Um, I would", false);
      if (chunks === 4)
        say("Um, I would add an index", true, [
          { word: "um", start: 1, end: 1.2 },
          { word: "index", start: 2, end: 2.5 },
        ]);
      if (chunks === options.dropAfterChunks) socket.close({ code: 1011 });
    });
  });
  return seen;
}

test("a spoken answer is transcribed live, drained, and measured", async ({ page }) => {
  const expectNoErrors = failOnPageErrors(page);
  const deepgram = await mockDeepgram(page);
  await startInterview(page, { mode: "voice" });
  await expect(page.getByText("Listening. Take your time.")).toBeVisible();
  await expect(page.getByText("Um, I would add an index")).toBeVisible();

  const saved = page.waitForResponse("**/api/interview/turn");
  await page.getByRole("button", { name: "I'm done answering" }).click();
  const answer = (await (await saved).json()).messages[1];
  expect(answer).toMatchObject({
    content: "Um, I would add an index and then measure it.",
    durationMs: 5000,
    fillerWordCount: 1,
  });
  expect(answer.responseLatencyMs).toBeGreaterThanOrEqual(1000);

  expect(deepgram.audioChunks).toBeGreaterThan(3);
  const query = new URL(deepgram.url).searchParams;
  expect(Object.fromEntries(query)).toMatchObject({
    model: "nova-3",
    filler_words: "true",
    interim_results: "true",
    punctuate: "true",
  });
  expectNoErrors();
});

test("a dropped connection moves to typing and keeps the words so far", async ({ page }) => {
  await mockDeepgram(page, { dropAfterChunks: 6 });
  await startInterview(page, { mode: "voice" });
  await expect(page.getByText("The transcription connection dropped.")).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue("Um, I would add an index");
});
