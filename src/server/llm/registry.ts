import { ConfigError, env, type Env } from "@/server/config/env";
import { createGeminiModel } from "./gemini";
import { createGroqModel } from "./groq";
import type { StructuredModel } from "./types";

/** Hosted models that have a key, in the order LLM_PROVIDERS lists them. */
export function configuredModels(config: Env = env()): StructuredModel[] {
  const models = config.LLM_PROVIDERS.flatMap((provider): StructuredModel[] => {
    if (provider === "gemini" && config.GEMINI_API_KEY) {
      return [createGeminiModel({ apiKey: config.GEMINI_API_KEY, model: config.GEMINI_MODEL })];
    }
    if (provider === "groq" && config.GROQ_API_KEY) {
      return [createGroqModel({ apiKey: config.GROQ_API_KEY, model: config.GROQ_MODEL })];
    }
    return [];
  });
  if (models.length === 0) {
    throw new ConfigError(
      'No language model is configured. Set GEMINI_API_KEY or GROQ_API_KEY in .env (both have free tiers), or LLM_PROVIDERS="scripted" for the offline demo.',
    );
  }
  return models;
}
