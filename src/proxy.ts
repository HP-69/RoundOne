import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/server/http/securityHeaders";
import { VISITOR_COOKIE, VISITOR_HEADER, VISITOR_ID } from "@/server/http/visitor";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Runs before every page and API route: identifies the visitor and sets the script policy. */
export function proxy(request: NextRequest) {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value;
  const known = existing && VISITOR_ID.test(existing);
  const id = known ? existing : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  // Always overwritten, so a client cannot choose its own identity with this header.
  requestHeaders.set(VISITOR_HEADER, id);

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  // Next.js reads the nonce for its own scripts from this request header.
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (!known) {
    response.cookies.set(VISITOR_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: ONE_YEAR,
    });
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|pcm-worklet.js).*)"] };
