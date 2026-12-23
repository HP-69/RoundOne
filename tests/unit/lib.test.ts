import { describe, expect, it } from "vitest";
import { locateQuote } from "@/shared/lib/evidence";
import { toSpeakable } from "@/features/interview/llm/aiInterviewer";
import { bandForScore, decideNextAction, reconcileBand } from "@/features/interview/domain/scoring";
import { aggregateSpeech, countFillerWords, countWords, wordsPerMinute } from "@/features/interview/domain/telemetry";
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
  const base = { depthScore: 2, followUpCount: 0, topicIndex: 0, topicCount: 5 };
  it.each([
    [base, "follow_up"],
    [{ ...base, followUpCount: 1 }, "follow_up"],
    [{ ...base, followUpCount: 2 }, "next_topic"],
    [{ ...base, depthScore: 3 }, "next_topic"],
    [{ ...base, topicIndex: 4 }, "follow_up"],
    [{ ...base, topicIndex: 4, followUpCount: 2 }, "finish"],
    [{ ...base, topicIndex: 4, depthScore: 5 }, "finish"],
  ])("%o -> %s", (input, expected) => expect(decideNextAction(input)).toBe(expected));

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
