import { NextResponse, type NextRequest } from "next/server";
import { VISITOR_COOKIE, VISITOR_HEADER, VISITOR_ID } from "@/server/http/visitor";

const ONE_YEAR = 60 * 60 * 24 * 365;

export function proxy(request: NextRequest) {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value;
  const known = existing && VISITOR_ID.test(existing);
  const id = known ? existing : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  // Always overwritten, so a client cannot choose its own identity with this header.
  requestHeaders.set(VISITOR_HEADER, id);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (!known) {
    response.cookies.set(VISITOR_COOKIE, id, {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: ONE_YEAR,
    });
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|pcm-worklet.js).*)"] };
