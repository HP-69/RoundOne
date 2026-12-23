import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { hit } from "@/server/http/rateLimit";

afterAll(() => db().$disconnect());

it("allows exactly the limit under concurrency, then resets on the hour", async () => {
  const key = randomUUID();
  const now = new Date("2099-01-01T10:45:00Z");
  const results = await Promise.all(Array.from({ length: 8 }, () => hit(key, 5, now)));
  expect(results.filter((r) => r.allowed)).toHaveLength(5);
  expect(results[0].retryAfterSeconds).toBe(15 * 60);
  await expect(hit(key, 5, new Date("2099-01-01T11:00:00Z"))).resolves.toMatchObject({ allowed: true });
  await db().rateLimit.deleteMany({ where: { key } });
});
