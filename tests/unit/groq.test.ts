import { describe, expect, it, vi } from "vitest";
import { createGroqModel } from "@/server/llm/groq";

const request = {
  task: "evaluate",
  system: "sys",
  prompt: "hi",
  jsonSchema: { type: "object", properties: {} },
  temperature: 0.1,
  timeoutMs: 1000,
};
const model = (response: () => Promise<Response>) => {
  const send = vi.fn((...args: Parameters<typeof fetch>) => (void args, response()));
  return { send, groq: createGroqModel({ apiKey: "k", model: "openai/gpt-oss-120b", fetch: send }) };
};

describe("Groq adapter", () => {
  it("asks for a strict schema and reads text and usage", async () => {
    const { send, groq } = model(async () =>
      Response.json({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 3, completion_tokens: 4 } }),
    );
    await expect(groq.generate(request)).resolves.toEqual({ text: "{}", inputTokens: 3, outputTokens: 4 });
    const body = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(body.reasoning_effort).toBe("low");
    expect(body.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { name: "evaluate", strict: true },
    });
  });

  it.each([
    [429, "slow down", "rate_limited"],
    [401, "bad key", "rejected"],
    [503, "down", "unavailable"],
    [400, '{"error":{"code":"json_validate_failed"}}', "bad_output"],
  ])("maps %i to a model error", async (status, text, kind) => {
    await expect(model(async () => new Response(text, { status })).groq.generate(request)).rejects.toMatchObject({
      kind,
    });
  });

  it("keeps the failed output, which may quote the candidate, out of the error", async () => {
    const body = { error: { code: "json_validate_failed", message: "bad json", failed_generation: "I was fired" } };
    const failure = model(async () => Response.json(body, { status: 400 })).groq.generate(request);
    await expect(failure).rejects.toThrow(/^Groq returned 400: json_validate_failed: bad json$/);
  });

  it("treats a network failure as unavailable", async () => {
    await expect(model(() => Promise.reject(new TypeError("offline"))).groq.generate(request)).rejects.toMatchObject({
      kind: "unavailable",
    });
  });
});
