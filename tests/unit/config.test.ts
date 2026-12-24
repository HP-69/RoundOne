import { describe, expect, it } from "vitest";
import { env, interviewerConfigured } from "@/server/config/env";
import { configuredModels } from "@/server/llm/registry";

const ids = (source: Record<string, string>) => configuredModels(env(source)).map((m) => m.id);

describe("model configuration", () => {
  it("uses Gemini first, then Groq", () =>
    expect(ids({ GEMINI_API_KEY: "a", GROQ_API_KEY: "b" })).toEqual(["gemini-3.5-flash-lite", "openai/gpt-oss-120b"]));
  it("respects the configured order", () =>
    expect(ids({ GEMINI_API_KEY: "a", GROQ_API_KEY: "b", LLM_PROVIDERS: "groq, gemini" })[0]).toBe(
      "openai/gpt-oss-120b",
    ));
  it("leaves out providers without a key", () =>
    expect(ids({ GROQ_API_KEY: "b", GEMINI_API_KEY: " " })).toEqual(["openai/gpt-oss-120b"]));
  it("explains what to do when nothing is configured", () =>
    expect(() => ids({})).toThrow(/GEMINI_API_KEY or GROQ_API_KEY/));
  it.each([
    [{}, false],
    [{ GEMINI_API_KEY: " ", OPENAI_API_KEY: "live calls still need a model to score them" }, false],
    [{ GROQ_API_KEY: "b", LLM_PROVIDERS: "gemini" }, false],
    [{ GROQ_API_KEY: "b" }, true],
    [{ LLM_PROVIDERS: "scripted" }, true],
  ])("knows whether an interview can run with %o", (source, expected) =>
    expect(interviewerConfigured(env(source))).toBe(expected),
  );
  it("treats empty settings as missing and uses the cheaper voice model by default", () =>
    expect(env({ OPENAI_API_KEY: " ", OPENAI_BASE_URL: "", OPENAI_REALTIME_MODEL: "" })).toMatchObject({
      OPENAI_API_KEY: undefined,
      OPENAI_BASE_URL: undefined,
      OPENAI_REALTIME_MODEL: "gpt-realtime-2.1-mini",
    }));
  it("rejects an unknown provider", () => expect(() => env({ LLM_PROVIDERS: "gmini" })).toThrow(/Invalid environment/));
});
