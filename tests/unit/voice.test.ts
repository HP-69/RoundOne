import { describe, expect, it } from "vitest";
import { applyResult, emptyTranscript, fullText, speechTiming, type SttResult } from "@/features/voice/transcriptState";

function result(
  transcript: string,
  flags: Partial<SttResult> = {},
  words: { start: number; end: number }[] = [],
): SttResult {
  return { ...flags, channel: { alternatives: [{ transcript, words }] } };
}
const play = (...results: SttResult[]) => results.reduce(applyResult, emptyTranscript);

describe("live transcript", () => {
  it("replaces interim text until it is final, and locks it on speech_final", () => {
    let state = play(result("I would"), result("I would use"));
    expect(state).toMatchObject({ locked: "", segment: "", interim: "I would use" });
    state = applyResult(state, result("I would use a queue", { is_final: true }));
    expect(state).toMatchObject({ locked: "", segment: "I would use a queue", interim: "" });
    state = applyResult(state, result("because it buffers.", { is_final: true, speech_final: true }));
    expect(state).toMatchObject({ locked: "I would use a queue because it buffers.", segment: "" });
  });

  it("keeps every part when the candidate stops mid-utterance", () => {
    const state = play(
      result("One.", { is_final: true, speech_final: true }),
      result("Two", { is_final: true }),
      result("three"),
    );
    expect(fullText(state)).toBe("One. Two three");
  });

  it("measures from first word to last, ignoring silent results", () => {
    const state = play(
      result("", { is_final: true }),
      result("hello there", { is_final: true }, [
        { start: 1.5, end: 1.9 },
        { start: 2, end: 2.4 },
      ]),
      result("friend", { is_final: true, speech_final: true }, [{ start: 5, end: 5.5 }]),
      result("", { is_final: true, speech_final: true }),
    );
    expect(speechTiming(state, 10_200, 10_000)).toEqual({ durationMs: 4000, responseLatencyMs: 1700 });
  });

  it("has no timing when nothing was said", () => expect(speechTiming(emptyTranscript, 0, 0)).toBeUndefined());
});
