import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createGenerator, type StructuredTask } from "@/server/llm/generator";
import { ModelError, type ModelErrorKind, type ModelRequest } from "@/server/llm/types";

const task: StructuredTask<{ n: number }> = {
  task: "t",
  schema: z.object({ n: z.number().max(5) }),
  system: "",
  prompt: "original",
  temperature: 0,
};

/** Replays strings as replies and error kinds as failures. */
function model(id: string, ...steps: (string | { fail: ModelErrorKind })[]) {
  const generate = vi.fn(async (request: ModelRequest) => {
    void request;
    const step = steps.shift()!;
    if (typeof step === "string") return { text: step };
    throw new ModelError(step.fail, id, step.fail);
  });
  return { id, generate };
}

describe("generator", () => {
  it("retries once with the reason when output breaks the schema", async () => {
    const a = model("a", '{"n": 9}', '{"n": 4}');
    await expect(createGenerator([a])(task)).resolves.toEqual({ value: { n: 4 }, model: "a" });
    expect(a.generate.mock.calls[1][0].prompt).toMatch(/^original[\s\S]*rejected/);
  });

  it("fails over to the next model and says which one answered", async () => {
    const generate = createGenerator([model("a", { fail: "unavailable" }), model("b", '{"n": 1}')]);
    await expect(generate(task)).resolves.toEqual({ value: { n: 1 }, model: "b" });
  });

  it("fails over when a model cannot produce valid output", async () => {
    const generate = createGenerator([model("a", "nope", ""), model("b", '{"n": 1}')]);
    await expect(generate(task)).resolves.toMatchObject({ model: "b" });
  });

  it("skips a rate-limited model until its cooldown ends", async () => {
    let time = 0;
    const a = model("a", { fail: "rate_limited" }, '{"n": 3}');
    const generate = createGenerator([a, model("b", '{"n": 1}', '{"n": 2}')], () => time);
    expect((await generate(task)).model).toBe("b");
    expect((await generate(task)).model).toBe("b");
    expect(a.generate).toHaveBeenCalledTimes(1);
    time = 60_001;
    expect((await generate(task)).model).toBe("a");
  });

  it("still tries a cooling model when it is the only one", async () => {
    const generate = createGenerator([model("a", { fail: "rate_limited" }, '{"n": 3}')]);
    await expect(generate(task)).rejects.toMatchObject({ kind: "rate_limited" });
    await expect(generate(task)).resolves.toMatchObject({ value: { n: 3 } });
  });

  it("accepts schema-valid output that keeps failing the soft check", async () => {
    const a = model("a", '{"n": 1}', '{"n": 2}');
    await expect(createGenerator([a])({ ...task, check: () => "not great" })).resolves.toMatchObject({
      value: { n: 2 },
    });
  });
});
