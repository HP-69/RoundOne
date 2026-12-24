import { ApiError, GoogleGenAI } from "@google/genai";
import { kindForStatus, ModelError, type StructuredModel } from "./types";

export function createGeminiModel({ apiKey, model }: { apiKey: string; model: string }): StructuredModel {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { retryOptions: { attempts: 2, maxDelay: 2 } },
  });
  return {
    id: model,
    async generate({ system, prompt, jsonSchema, temperature, timeoutMs }) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: system,
            temperature,
            // Covers the retry as well.
            abortSignal: AbortSignal.timeout(timeoutMs),
            responseMimeType: "application/json",
            responseJsonSchema: jsonSchema,
          },
        });
        return {
          text: response.text ?? "",
          inputTokens: response.usageMetadata?.promptTokenCount,
          outputTokens: response.usageMetadata?.candidatesTokenCount,
        };
      } catch (cause) {
        const kind = cause instanceof ApiError ? kindForStatus(cause.status) : "unavailable";
        throw new ModelError(kind, model, `Gemini request failed: ${(cause as Error).message}`, { cause });
      }
    },
  };
}
