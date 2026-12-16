/**
 * Per-request CSP nonce (CSP nonce round).
 *
 * Runs on document/page requests only: API routes, Next static
 * assets, the image optimizer and public files keep the static
 * baseline headers from next.config.ts (frame-ancestors/base-uri
 * + the rest of the hardening set) and skip this hop entirely.
 *
 * The policy is set on the request headers so Next's renderer can
 * extract the nonce and stamp its own scripts, on the response so
 * the browser enforces it, and mirrored as `x-nonce` for the root
 * layout to pass to the next-themes inline script. A fresh nonce
 * per request — never cached, never shared between visitors.
 */
import { NextResponse, type NextRequest } from "next/server";
import { buildContentSecurityPolicy, generateNonce } from "@/lib/shared/csp";

export function middleware(request: NextRequest) {
  const nonce = generateNonce();
  const policy = buildContentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  // Agentic-c hreflang: language normally lives in a cookie on
  // one URL, which search engines cannot map. An explicit
  // ?lang=en|ar (the hreflang alternate) is honoured for THIS
  // request by presenting it as the language cookie to the
  // renderer — no Set-Cookie, so a shared ?lang=ar link never
  // silently flips the visitor's saved language.
  const langParam = request.nextUrl.searchParams.get("lang");
  if (langParam === "en" || langParam === "ar") {
    const kept = (requestHeaders.get("cookie") ?? "")
      .split(";")
      .map((part) => part.trim())
      .filter((part) => part && !part.startsWith("seat-invitation-lang="));
    kept.push(`seat-invitation-lang=${langParam}`);
    requestHeaders.set("cookie", kept.join("; "));
  }
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    /*
     * Page/document requests only. Excluded: api, _next/static,
     * _next/image, favicon, and public files by extension
     * (imagery, music, fonts, og image) — none of those is a
     * document a script-src policy can protect, and the static
     * baseline in next.config.ts still covers them.
     */
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|mp3|m4a|ogg|woff|woff2|ttf|txt|xml)$).*)",
  ],
};
