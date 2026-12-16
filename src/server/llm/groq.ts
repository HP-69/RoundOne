import { withoutLimits } from "./jsonSchema";
import { kindForStatus, ModelError, type StructuredModel } from "./types";

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 30_000;

type ChatCompletion = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** Groq's OpenAI-compatible API. Strict schemas need a gpt-oss model. */
export function createGroqModel(options: { apiKey: string; model: string; fetch?: typeof fetch }): StructuredModel {
  const { apiKey, model, fetch: send = fetch } = options;
  return {
    id: model,
    async generate({ task, system, prompt, jsonSchema, temperature }) {
      let response: Response;
      try {
        response = await send(ENDPOINT, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            model,
            temperature,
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
        const detail = (await response.text().catch(() => "")).slice(0, 300);
        // Groq reports its own failed generations as a 400; those are worth another try.
        const kind = detail.includes("json_validate_failed") ? "bad_output" : kindForStatus(response.status);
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
