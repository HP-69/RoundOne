import { headers } from "next/headers";
import { env } from "@/server/config/env";
import { db } from "@/server/db/client";
import { ApiError } from "./apiError";
import { visitorId } from "./visitor";

const HOUR = 60 * 60 * 1000;

/** Requests per visitor per hour. Sized for keen practice, not for scripts. */
const LIMITS = {
  start: 12,
  turn: 150,
  voice: 200,
  upload: 20,
  github: 30,
  realtime: 20,
} as const;
export type LimitedAction = keyof typeof LIMITS;

/** People behind one address share it, so an address gets more room than a visitor. */
const ADDRESS_ALLOWANCE = 5;
const CLEANUP_CHANCE = 0.01;

/** Counts one hit and reports whether it is within the limit. Atomic, so instances can share the table. */
export async function hit(
  key: string,
  limit: number,
  now = new Date(),
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const windowStart = new Date(Math.floor(now.getTime() / HOUR) * HOUR);
  const { count } = await db().rateLimit.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart, count: 1 },
    update: { count: { increment: 1 } },
  });
  if (Math.random() < CLEANUP_CHANCE) await db().rateLimit.deleteMany({ where: { windowStart: { lt: windowStart } } });
  return {
    allowed: count <= limit,
    retryAfterSeconds: Math.ceil((windowStart.getTime() + HOUR - now.getTime()) / 1000),
  };
}

/** Throws a 429 once the caller has used up this hour's allowance for `action`. */
export async function enforceRateLimit(action: LimitedAction): Promise<void> {
  const checks = [hit(`${action}:visitor:${await visitorId()}`, LIMITS[action])];
  const address = await clientAddress();
  if (address) checks.push(hit(`${action}:address:${address}`, LIMITS[action] * ADDRESS_ALLOWANCE));

  const refused = (await Promise.all(checks)).filter((result) => !result.allowed);
  if (refused.length === 0) return;
  const wait = Math.max(...refused.map((r) => r.retryAfterSeconds));
  throw new ApiError(429, `You've reached the hourly limit. Try again in ${Math.ceil(wait / 60)} minutes.`, {
    "Retry-After": String(wait),
  });
}

/** The entry our own proxy appended. Earlier entries, and the header without a proxy, can be forged. */
async function clientAddress(): Promise<string | null> {
  if (!env().TRUST_PROXY) return null;
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;
}
