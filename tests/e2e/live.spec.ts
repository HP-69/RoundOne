import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { TEST_DATABASE_URL } from "../testDatabase";
import { failOnPageErrors, setUpInterview } from "./helpers";

const run = promisify(execFile);

type Peer = { peer: RTCPeerConnection; channel?: RTCDataChannel; received: string[] };
declare global {
  interface Window {
    openAi: Peer[];
  }
}

/**
 * Stands in for OpenAI's end of the call with a second WebRTC peer in the same page, so the microphone, the audio
 * path, the meters and the event channel are all real. Only our server's exchange with OpenAI is replaced.
 */
async function mockOpenAi(page: Page) {
  const seen = { calls: 0, offer: "" };
  await page.addInitScript(() => {
    window.openAi = [];
  });
  await page.route("**/api/realtime/session", async (route) => {
    seen.calls++;
    seen.offer = route.request().postDataJSON().sdpOffer;
    const sdpAnswer = await page.evaluate(async (sdp) => {
      const peer = new RTCPeerConnection();
      const end: Peer = { peer, received: [] };
      window.openAi.push(end);
      peer.addEventListener("datachannel", ({ channel }) => {
        end.channel = channel;
        channel.addEventListener("message", ({ data }) => end.received.push(data));
      });
      const audio = new AudioContext();
      const tone = new OscillatorNode(audio, { frequency: 220 });
      const out = audio.createMediaStreamDestination();
      tone.connect(new GainNode(audio, { gain: 0.2 })).connect(out);
      tone.start();
      out.stream.getTracks().forEach((track) => peer.addTrack(track, out.stream));
      await peer.setRemoteDescription({ type: "offer", sdp });
      await peer.setLocalDescription(await peer.createAnswer());
      if (peer.iceGatheringState !== "complete")
        await new Promise<void>((resolve) =>
          peer.addEventListener("icegatheringstatechange", () => peer.iceGatheringState === "complete" && resolve()),
        );
      return peer.localDescription!.sdp;
    }, seen.offer);
    await route.fulfill({ json: { sdpAnswer, minutes: 23 } });
  });
  return seen;
}

const emit = (page: Page, event: object) =>
  page.evaluate((data) => window.openAi.at(-1)!.channel!.send(data), JSON.stringify(event));

/** Saves a turn the way the server does while it runs a call. */
async function saveTurn(page: Page, reply: string, question: string, scored: boolean, ended = false) {
  const turn = {
    answer: {
      content: reply,
      telemetry: { wordCount: 8, fillerWordCount: 0, durationMs: 4000, responseLatencyMs: 700 },
      tested: scored ? { topicIndex: 0, difficulty: 1, solidity: 3, skipped: false } : null,
    },
    question,
    state: { topicIndex: 0, difficulty: 1, clarifications: 0, introduced: true, asked: [] },
    ended,
  };
  const id = page.url().split("/").at(-1)!;
  await run(process.execPath, ["--import", "tsx", "tests/e2e/saveTurn.ts", id, JSON.stringify(turn)], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}

async function join(page: Page) {
  await page.getByRole("button", { name: "Start talking" }).click();
  await expect(page.getByText("Live · WebRTC")).toBeVisible();
}

test("a live conversation shows both voices, saves the transcript and ends in a report", async ({ page }) => {
  const expectNoErrors = failOnPageErrors(page);
  const openAi = await mockOpenAi(page);
  await setUpInterview(page, { mode: "live" });
  await join(page);
  expect(openAi.offer).toContain("webrtc-datachannel");
  await expect
    .poll(() => page.evaluate(() => window.openAi[0].received))
    .toEqual([JSON.stringify({ type: "input_audio_buffer.clear" })]);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("about yourself");
  const end = page.getByRole("button", { name: "End & grade interview" });
  await expect(end).toBeDisabled();

  // The interviewer's ring follows the volume of the audio really arriving over WebRTC.
  await emit(page, { type: "output_audio_buffer.started" });
  await emit(page, { type: "response.output_audio_transcript.delta", response_id: "r1", delta: "What is a " });
  await emit(page, { type: "response.output_audio_transcript.delta", response_id: "r1", delta: "partition?" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What is a partition?");
  await expect(page.getByText("Speaking", { exact: true })).toBeVisible();
  const loudest = () =>
    page.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll<HTMLElement>("span[style*='scale(']")].map((e) =>
          Number(/scale\(([\d.]+)/.exec(e.style.transform)?.[1] ?? 1),
        ),
      ),
    );
  await expect.poll(loudest).toBeGreaterThan(1.1);

  const transcript = page.getByRole("log", { name: "Conversation" });
  await emit(page, {
    type: "conversation.item.input_audio_transcription.completed",
    item_id: "i",
    transcript: "I build payment systems.",
  });
  await expect(transcript).toContainText("I build payment systems.");
  await saveTurn(page, "I build payment systems.", "What is a partition?", false);
  await emit(page, { type: "output_audio_buffer.stopped" });
  await expect(transcript.getByText("What is a partition?")).toBeVisible();
  await expect(transcript.getByText("I build payment systems.")).toHaveCount(1);
  await expect(end).toBeDisabled();

  await page.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(page.getByText("Muted", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Unmute" }).click();
  await page.getByRole("button", { name: "Hide transcript" }).click();
  await expect(transcript).toBeHidden();

  await saveTurn(page, "A partition is an ordered log that consumers read by offset.", "And replicas?", true);
  await emit(page, { type: "output_audio_buffer.stopped" });
  await end.click();
  await expect(page).toHaveURL(/\/report\//, { timeout: 15_000 });
  await expect(page.getByText("A partition is an ordered log")).toBeVisible();
  expectNoErrors();
});

test("the report is written without a click once the interviewer has said goodbye", async ({ page }) => {
  await mockOpenAi(page);
  await setUpInterview(page, { mode: "live" });
  await join(page);
  await saveTurn(page, "It is a log split into partitions.", "Thank you, goodbye.", true, true);
  await page.evaluate(() => window.openAi[0].peer.close());
  await expect(page).toHaveURL(/\/report\//, { timeout: 20_000 });
});

test("an interview that ends before any answer leads to a new one", async ({ page }) => {
  await mockOpenAi(page);
  await setUpInterview(page, { mode: "live" });
  await join(page);
  await saveTurn(page, "Sorry, I have to stop here.", "Thank you, goodbye.", false, true);
  await page.evaluate(() => window.openAi[0].peer.close());
  await expect(page.getByRole("heading", { name: "This interview is over" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await page.getByRole("link", { name: "Start a new interview" }).click();
  await expect(page.getByLabel("Job title")).toBeVisible();
});

test("a dropped call reconnects by itself", async ({ page }) => {
  const openAi = await mockOpenAi(page);
  await setUpInterview(page, { mode: "live" });
  await join(page);
  await page.evaluate(() => window.openAi[0].channel!.close());
  await expect(page.getByText("Reconnecting")).toBeVisible();
  await expect(page.getByText("Live · WebRTC")).toBeVisible();
  expect(openAi.calls).toBe(2);
});

test("when the call can't start, the interview carries on by typing", async ({ page }) => {
  await page.route("**/api/realtime/session", (route) =>
    route.fulfill({ status: 502, json: { error: "The voice service isn't responding." } }),
  );
  await setUpInterview(page, { mode: "live" });
  await page.getByRole("button", { name: "Start talking" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't responding" })).toBeVisible();
  await page.getByRole("button", { name: "Continue by typing" }).click();
  await expect(page.getByText("Fallback")).toBeVisible();
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByLabel("Your answer").fill("I build payment systems.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Topic 1 of 3")).toBeVisible();
});

test("GitHub projects are previewed before the interview", async ({ page }) => {
  const repo = { url: "https://github.com/ada/nano-db", description: "A small database", stars: 3, updatedAt: "" };
  await page.route("**/api/candidate/github", (route) =>
    route.fulfill({
      json: {
        username: "ada",
        name: "",
        bio: "",
        profileUrl: "",
        languages: ["Go"],
        repos: [{ ...repo, name: "nano-db", stack: ["Go"], patterns: ["B+ tree"], highlights: [], readmeExcerpt: "" }],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Fetch projects" })).toBeDisabled();
  await page.getByLabel("GitHub profile").fill("ada");
  await page.getByLabel("GitHub profile").press("Enter");
  const preview = page.getByRole("region", { name: "Projects the interviewer will know about" });
  await expect(preview.getByRole("link", { name: "nano-db" })).toBeVisible();
  await expect(preview.getByText("B+ tree")).toBeVisible();
});
