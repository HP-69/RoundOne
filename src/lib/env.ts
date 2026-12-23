export class ConfigError extends Error {}

export type LlmProvider = "gemini" | "scripted";

export function llmProvider(): LlmProvider {
  return process.env.LLM_PROVIDER === "scripted" ? "scripted" : "gemini";
}

export const deepgramConfigured = () => Boolean(process.env.DEEPGRAM_API_KEY);
