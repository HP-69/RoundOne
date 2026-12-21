import { ApiError, GoogleGenAI } from "@google/genai";
import { kindForStatus, ModelError, type StructuredModel } from "./types";

const REQUEST_TIMEOUT_MS = 30_000;

export function createGeminiModel({ apiKey, model }: { apiKey: string; model: string }): StructuredModel {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: REQUEST_TIMEOUT_MS, retryOptions: { attempts: 2, maxDelay: 2 } },
  });
  return {
    id: model,
    async generate({ system, prompt, jsonSchema, temperature }) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: system,
            temperature,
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
