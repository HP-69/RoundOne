import { cookies, headers } from "next/headers";

export const VISITOR_COOKIE = "verdict_visitor";
/** Carries a brand-new id from the proxy to the page handling that same first request. */
export const VISITOR_HEADER = "x-verdict-visitor";
export const VISITOR_ID = /^[0-9a-f-]{36}$/;

/**
 * Anonymous owner of interviews: a random, unguessable id in an httpOnly cookie set by src/proxy.ts.
 * It keeps visitors out of each other's interviews without asking anyone to sign in.
 */
export async function visitorId(): Promise<string> {
  const id = (await headers()).get(VISITOR_HEADER) ?? (await cookies()).get(VISITOR_COOKIE)?.value;
  if (!id || !VISITOR_ID.test(id)) throw new Error("Request did not pass through the visitor proxy");
  return id;
}
