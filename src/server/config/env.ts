import { z } from "zod";

export class ConfigError extends Error {}

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);
const providerSchema = z.enum(["gemini", "groq", "scripted"]);
export type Provider = z.infer<typeof providerSchema>;

const envSchema = z.object({
  DATABASE_URL: optional,
  LLM_PROVIDERS: z
    .string()
    .optional()
    .transform((value) => (value?.trim() || "gemini,groq").split(",").map((name) => name.trim()))
    .pipe(z.array(providerSchema)),
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: optional.transform((value) => value ?? "gemini-3.5-flash-lite"),
  GROQ_API_KEY: optional,
  GROQ_MODEL: optional.transform((value) => value ?? "openai/gpt-oss-120b"),
  DEEPGRAM_API_KEY: optional,
  /** Set to "true" only behind a proxy that appends the client address to X-Forwarded-For. */
  TRUST_PROXY: optional.transform((value) => value === "true"),
});
export type Env = z.infer<typeof envSchema>;

/** Read on use, not on import, so `next build` runs without any configuration. */
export function env(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) throw new ConfigError(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export const isDemoMode = () => env().LLM_PROVIDERS.includes("scripted");
export const voiceEnabled = () => Boolean(env().DEEPGRAM_API_KEY);
