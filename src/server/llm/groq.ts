import { withoutLimits } from "./jsonSchema";
import { kindForStatus, ModelError, type StructuredModel } from "./types";

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

type ChatCompletion = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** Only the code and message: the body can also hold the failed output, which may quote the candidate and must not be logged. */
function describeFailure(body: string): string {
  try {
    const { error } = JSON.parse(body) as { error?: { code?: string; message?: string } };
    return [error?.code, error?.message].filter(Boolean).join(": ").slice(0, 300);
  } catch {
    return "no details";
  }
}

/** Groq's OpenAI-compatible API. Strict schemas need a gpt-oss model. */
export function createGroqModel(options: { apiKey: string; model: string; fetch?: typeof fetch }): StructuredModel {
  const { apiKey, model, fetch: send = fetch } = options;
  return {
    id: model,
    async generate({ task, system, prompt, jsonSchema, temperature, timeoutMs }) {
      let response: Response;
      try {
        response = await send(ENDPOINT, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            model,
            temperature,
            // Someone is waiting for the reply. Other models reject this option.
            ...(model.startsWith("openai/gpt-oss") && { reasoning_effort: "low" }),
            messages: [
              { role: "system", content: system },
              { role: "user", content: prompt },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: task, strict: true, schema: withoutLimits(jsonSchema) },
            },
          }),
        });
      } catch (cause) {
        throw new ModelError("unavailable", model, "Groq could not be reached", { cause });
      }
      if (!response.ok) {
        const detail = describeFailure(await response.text().catch(() => ""));
        // Groq reports its own failed generations as a 400; those are worth another try.
        const kind = detail.startsWith("json_validate_failed") ? "bad_output" : kindForStatus(response.status);
        throw new ModelError(kind, model, `Groq returned ${response.status}: ${detail}`);
      }
      const data = (await response.json()) as ChatCompletion;
      return {
        text: data.choices?.[0]?.message?.content ?? "",
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      };
    },
  };
}
