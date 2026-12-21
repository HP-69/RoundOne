import { z } from "zod";

type Json = Record<string, unknown>;

export function toJsonSchema(schema: z.ZodType): Json {
  const json = z.toJSONSchema(schema) as Json;
  delete json.$schema;
  return json;
}

/** Limits that strict constrained decoding may not support. Zod still enforces them on the reply. */
const LIMIT_KEYWORDS = new Set([
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minItems",
  "maxItems",
  "multipleOf",
  "default",
]);

/** Drops limit keywords but restates them in the description, so the model still knows about them. */
export function withoutLimits(schema: Json): Json {
  const limits: string[] = [];
  const out: Json = {};
  for (const [key, value] of Object.entries(schema)) {
    if (LIMIT_KEYWORDS.has(key) && typeof value !== "object") {
      // Zod emits safe-integer bounds for int(); they carry no information.
      if (Math.abs(Number(value)) !== Number.MAX_SAFE_INTEGER) limits.push(`${key} ${value}`);
    } else if (key === "properties") {
      out[key] = Object.fromEntries(
        Object.entries(value as Json).map(([name, child]) => [name, withoutLimits(child as Json)]),
      );
    } else if (key === "items") {
      out[key] = withoutLimits(value as Json);
    } else if (key === "anyOf") {
      out[key] = (value as Json[]).map(withoutLimits);
    } else {
      out[key] = value;
    }
  }
  if (limits.length) out.description = [schema.description, `(${limits.join(", ")})`].filter(Boolean).join(" ");
  return out;
}
