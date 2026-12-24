export type ModelRequest = {
  /** Identifies the task in logs, e.g. "evaluate_answer". */
  task: string;
  system: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  temperature: number;
  timeoutMs: number;
};

export type ModelReply = { text: string; inputTokens?: number; outputTokens?: number };

/** A hosted model that can answer in JSON. Adapters translate every failure into a ModelError. */
export interface StructuredModel {
  readonly id: string;
  generate(request: ModelRequest): Promise<ModelReply>;
}

export type ModelErrorKind = "rate_limited" | "rejected" | "unavailable" | "bad_output";

export class ModelError extends Error {
  constructor(
    readonly kind: ModelErrorKind,
    readonly model: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ModelError";
  }
}

export function kindForStatus(status: number): ModelErrorKind {
  if (status === 429) return "rate_limited";
  return status >= 400 && status < 500 && status !== 408 ? "rejected" : "unavailable";
}
