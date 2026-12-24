import { z } from "zod";
import { log } from "@/server/observability/logger";
import { toJsonSchema } from "./jsonSchema";
import { ModelError, type StructuredModel } from "./types";

export type StructuredTask<T> = {
  task: string;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  temperature: number;
  timeoutMs?: number;
  /** Returns a complaint to send back to the model, or null when the output is acceptable. */
  check?: (value: T) => string | null;
};

export type Generated<T> = { value: T; model: string };
export type Generate = <T>(task: StructuredTask<T>) => Promise<Generated<T>>;

const ATTEMPTS_PER_MODEL = 2;
const COOLDOWN_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Tries each model in order. A model gets one corrective retry for bad output; any other failure
 * moves on to the next. A rate-limited model is skipped for a minute, unless nothing else is left.
 */
export function createGenerator(models: StructuredModel[], now: () => number = Date.now): Generate {
  const coolingUntil = new Map<string, number>();

  return async function generate<T>(task: StructuredTask<T>): Promise<Generated<T>> {
    const ready = models.filter((m) => (coolingUntil.get(m.id) ?? 0) <= now());
    let failure: ModelError | undefined;

    for (const model of ready.length ? ready : models) {
      try {
        return { value: await runModel(model, task), model: model.id };
      } catch (error) {
        if (!(error instanceof ModelError)) throw error;
        failure = error;
        if (error.kind === "rate_limited") coolingUntil.set(model.id, now() + COOLDOWN_MS);
        log.warn("llm.model_failed", { task: task.task, model: model.id, kind: error.kind, message: error.message });
      }
    }
    throw failure ?? new Error("No models configured");
  };
}

async function runModel<T>(model: StructuredModel, task: StructuredTask<T>): Promise<T> {
  const jsonSchema = toJsonSchema(task.schema);
  let complaint: string | null = null;
  let usable: { value: T } | undefined;

  for (let attempt = 1; attempt <= ATTEMPTS_PER_MODEL; attempt++) {
    const startedAt = performance.now();
    const prompt: string = complaint
      ? `${task.prompt}\n\nYour previous reply was rejected: ${complaint}\nReply again with that fixed.`
      : task.prompt;
    try {
      const reply = await model.generate({
        task: task.task,
        system: task.system,
        prompt,
        temperature: task.temperature,
        timeoutMs: task.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        jsonSchema,
      });
      const parsed = parseReply(reply.text, task.schema);
      complaint = parsed.ok ? (task.check?.(parsed.value) ?? null) : parsed.error;
      if (parsed.ok) usable = { value: parsed.value };
      log.info("llm.call", {
        task: task.task,
        model: model.id,
        attempt,
        accepted: complaint === null,
        ms: Math.round(performance.now() - startedAt),
        inputTokens: reply.inputTokens,
        outputTokens: reply.outputTokens,
      });
      if (parsed.ok && !complaint) return parsed.value;
    } catch (error) {
      if (!(error instanceof ModelError) || error.kind !== "bad_output") throw error;
      complaint = "the output did not match the JSON schema";
    }
  }
  // Valid JSON that only failed the softer check is still usable; callers repair what they must.
  if (usable) return usable.value;
  throw new ModelError("bad_output", model.id, `Output does not match the schema: ${complaint}`);
}

function parseReply<T>(text: string, schema: z.ZodType<T>): { ok: true; value: T } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: text ? "the reply is not valid JSON" : "the reply was empty" };
  }
  const result = schema.safeParse(json);
  return result.success ? { ok: true, value: result.data } : { ok: false, error: z.prettifyError(result.error) };
}
