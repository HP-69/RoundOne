import { describe, expect, it } from "vitest";
import { runSample } from "@/evals/runSample";
import { SAMPLES } from "@/evals/samples";
import { createScriptedLlm } from "@/features/interview/llm/scripted";

describe("sample transcripts", () => {
  it("has ten samples", () => expect(SAMPLES).toHaveLength(10));

  it.each(SAMPLES)("$name", async (sample) => {
    const { path, problems, state } = await runSample(sample, createScriptedLlm());
    expect(problems).toEqual([]);
    expect(path).toBe(sample.scriptedPath);
    expect(state.report?.avgWpm).toBeCloseTo(140, -1);
  });

  it("scores every strong sample above every weak one", async () => {
    const results = await Promise.all(SAMPLES.map((s) => runSample(s, createScriptedLlm())));
    const scores = (quality: string) =>
      results.filter((r) => r.sample.quality === quality).map((r) => r.state.report!.overallScore);
    expect(Math.min(...scores("strong"))).toBeGreaterThan(Math.max(...scores("weak")));
  });
});
