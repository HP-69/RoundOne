import { expect, it } from "vitest";
import { z } from "zod";
import { toJsonSchema, withoutLimits } from "@/server/llm/jsonSchema";

it("moves limits into descriptions at every depth and keeps the shape", () => {
  const schema = toJsonSchema(
    z.object({
      score: z.number().int().min(1).max(5).describe("Depth"),
      tags: z.array(z.object({ name: z.string().max(9) })).length(2),
    }),
  );
  expect(withoutLimits(schema)).toEqual({
    type: "object",
    required: ["score", "tags"],
    additionalProperties: false,
    properties: {
      score: { type: "integer", description: "Depth (minimum 1, maximum 5)" },
      tags: {
        type: "array",
        description: "(minItems 2, maxItems 2)",
        items: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: { name: { type: "string", description: "(maxLength 9)" } },
        },
      },
    },
  });
});

it("does not confuse a property named like a limit with a limit", () => {
  const schema = toJsonSchema(z.object({ format: z.string(), pattern: z.string() }));
  expect(Object.keys(withoutLimits(schema).properties as object)).toEqual(["format", "pattern"]);
});
