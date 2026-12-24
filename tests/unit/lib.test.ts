import { describe, expect, it } from "vitest";
import { locateQuote } from "@/shared/lib/evidence";
import { toSpeakable } from "@/features/interview/llm/aiInterviewer";
import { bandForScore, decideNextAction, reconcileBand } from "@/features/interview/domain/scoring";
import { aggregateSpeech, countFillerWords, countWords, wordsPerMinute } from "@/features/interview/domain/telemetry";
import { startingDifficulty } from "@/features/interview/domain/depth";
import type { Difficulty } from "@/features/interview/schemas";
import { answer } from "./fixtures";

describe("filler words", () => {
  it.each([
    ["Um, so, uh, I would like to use a queue", 2],
    ["It was, like, really slow, you know", 1 + 1],
    ["Do you know what an index looks like", 0],
    ["ummm uhh", 2],
    ["The umbrella term is likely fine", 0],
    ["", 0],
  ])("%s", (text, expected) => expect(countFillerWords(text)).toBe(expected));
});

describe("speech metrics", () => {
  it("counts contractions and hyphenated words once", () => expect(countWords("It's a write-ahead log.")).toBe(4));

  it("computes words per minute, and nothing for typed or sub-second answers", () => {
    expect(wordsPerMinute(75, 30_000)).toBe(150);
    expect(wordsPerMinute(75, null)).toBeNull();
    expect(wordsPerMinute(1, 400)).toBeNull();
  });

  it("weights pace by speaking time and ignores typed answers", () => {
    const metrics = aggregateSpeech([
      answer("one two three four", 2000, 1000).telemetry,
      answer("um one", 1000, 2000).telemetry,
      answer("typed answer with uh plenty of words in it").telemetry,
    ]);
    expect(metrics).toEqual({ avgWpm: 120, totalFillerWords: 2, avgResponseLatencyMs: 1500 });
  });

  it("reports no pace or latency for an all-typed interview", () => {
    expect(aggregateSpeech([answer("typed").telemetry])).toEqual({
      avgWpm: null,
      totalFillerWords: 0,
      avgResponseLatencyMs: null,
    });
  });
});

describe("routing and bands", () => {
  const at = (...asked: [Difficulty, number][]) =>
    asked.map(([difficulty, depthScore]) => ({ difficulty, depthScore }));
  it.each([
    ["a good answer earns a harder question", at([1, 3]), "go_deeper", 2],
    ["and another", at([1, 4], [2, 3]), "go_deeper", 3],
    ["until the top", at([2, 4], [3, 5]), "next_topic", undefined],
    ["a thin answer gets a second chance", at([2, 2]), "follow_up", 2],
    ["which can still lead on", at([2, 2], [2, 4]), "go_deeper", 3],
    ["a second thin answer eases off", at([2, 2], [2, 2]), "follow_up", 1],
    ["a missing answer eases off at once", at([2, 1]), "follow_up", 1],
    ["a level already missed is not asked again", at([2, 1], [1, 4]), "next_topic", undefined],
    ["a level already passed is not asked again", at([1, 4], [2, 1]), "follow_up", 2],
    ["the basics get a second chance too", at([1, 1]), "follow_up", 1],
    ["but only one", at([1, 1], [1, 2]), "next_topic", undefined],
    ["two follow-ups is the limit", at([2, 1], [1, 1], [1, 2]), "next_topic", undefined],
  ] as const)("%s", (_, asked, action, difficulty) => {
    const decision = decideNextAction({ asked: [...asked], topicIndex: 0, topicCount: 5 });
    expect(decision).toEqual(difficulty ? { action, difficulty } : { action });
  });

  it("finishes after the last topic, and never probes a skipped question", () => {
    const last = { topicIndex: 4, topicCount: 5 };
    expect(decideNextAction({ ...last, asked: at([2, 2]) }).action).toBe("follow_up");
    expect(decideNextAction({ ...last, asked: at([3, 5]) }).action).toBe("finish");
    expect(decideNextAction({ ...last, asked: at([2, 1]), skipped: true }).action).toBe("finish");
  });

  it("starts everyone on the basics, and juniors on every topic", () => {
    expect([0, 1].map((i) => startingDifficulty("senior", i))).toEqual([1, 2]);
    expect([0, 1].map((i) => startingDifficulty("junior", i))).toEqual([1, 1]);
  });

  it("lets the model move the band by one step at most", () => {
    expect(bandForScore(1.5)).toBe("No Hire");
    expect(reconcileBand(1.5, "Strong Hire")).toBe("Lean No Hire");
    expect(reconcileBand(3.6, "Lean No Hire")).toBe("Lean No Hire");
    expect(reconcileBand(4.8, "No Hire")).toBe("Hire");
  });
});

describe("evidence", () => {
  it("returns the source's own characters", () => {
    const source = "Yes. We hash the key, then pick a shard.";
    const found = locateQuote(source, "we hash the KEY then pick");
    expect(found?.text).toBe("We hash the key, then pick");
    expect(source.slice(found!.start, found!.end)).toBe(found!.text);
  });

  it("does not match inside a word, out of order, or an empty quote", () => {
    expect(locateQuote("indexes help", "index")).toBeNull();
    expect(locateQuote("a b c", "c b")).toBeNull();
    expect(locateQuote("a b c", " ... ")).toBeNull();
  });
});

it("strips markdown before text to speech", () => {
  expect(toSpeakable("## Hi\n- Use **B-trees** and `EXPLAIN`?")).toBe("Hi Use B-trees and EXPLAIN?");
});
