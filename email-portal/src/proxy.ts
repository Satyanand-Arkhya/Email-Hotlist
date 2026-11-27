import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce } from "./server/security/csp";

/**
 * Runs before every page request: adds a per-request Content-Security-Policy nonce.
 * Proxy is only for this kind of quick work — sign-in and permission checks happen on the server
 * in every page and API route (Next.js guidance; Project Plan 1.5).
 */
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    https: request.nextUrl.protocol === "https:",
  });

  // Next.js reads the nonce from the request's CSP header and adds it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: API responses are JSON, static files never run scripts.
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
