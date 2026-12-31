/**
 * Per-request CSP nonce + Transform6 public language URLs.
 *
 * Public face: /en/… and /ar/… own the language. A prefixed
 * arrival rewrites internally to the existing page with that
 * language presented as the cookie to the renderer — no
 * Set-Cookie, so a shared /ar link shows Arabic to everyone
 * without flipping their saved language. An unprefixed public
 * arrival negotiates once (cookie → Accept-Language → Arabic
 * default) and 307-redirects to the prefixed canonical, query
 * preserved. Internal links are prefixed (localizedHref), so a
 * shared /ar link keeps Arabic click after click with no
 * negotiation hop — the site sends Referrer-Policy: no-referrer,
 * so language is carried by links, never inferred.
 *
 * App, guest and door surfaces are never negotiated: their
 * URLs and cookie language are byte-identical to before, so
 * links already in WhatsApp chats keep working. App entry from
 * a public page carries ?lang= on the link itself.
 *
 * CSP is unchanged: fresh nonce per request on both the request
 * headers (Next stamps its scripts) and the response. Static
 * prerendering is NOT claimed here — that needs the hash-manifest
 * spike verdict (docs/adr-public-pages-static-csp.md).
 */
import { NextResponse, type NextRequest } from "next/server";
import { buildContentSecurityPolicy, generateNonce } from "@/lib/shared/csp";
import {
  isPublicPath,
  negotiatePublicLang,
  parsePrefixedAppEntry,
  parsePrefixedPublicPath,
  prefixedPublicPath,
} from "@/lib/shared/public-lang";
import type { Lang } from "@/lib/i18n-core";

const LANG_COOKIE = "seat-invitation-lang";

function withLangCookie(headers: Headers, lang: Lang): void {
  const kept = (headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith(`${LANG_COOKIE}=`));
  kept.push(`${LANG_COOKIE}=${lang}`);
  headers.set("cookie", kept.join("; "));
}

export function middleware(request: NextRequest) {
  const nonce = generateNonce();
  const policy = buildContentSecurityPolicy(nonce);
  const { pathname, searchParams } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const prefixed = parsePrefixedPublicPath(pathname);
  if (prefixed) {
    withLangCookie(requestHeaders, prefixed.lang);
    const url = request.nextUrl.clone();
    url.pathname = prefixed.path;
    url.searchParams.delete("lang");
    const response = NextResponse.rewrite(url, {
      request: { headers: requestHeaders },
    });
    response.headers.set("Content-Security-Policy", policy);
    return response;
  }

  // Efficiency37: a prefixed app entry (/en/studio, /ar/home,
  // /en/events/new) follows the pattern the public face teaches —
  // 307 to the real app URL with the language carried as ?lang=
  // (the prefix wins over any stale ?lang=), other query kept.
  const appEntry = parsePrefixedAppEntry(pathname);
  if (appEntry) {
    const url = request.nextUrl.clone();
    url.pathname = appEntry.path;
    url.searchParams.set("lang", appEntry.lang);
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (isPublicPath(pathname)) {
    const explicit = searchParams.get("lang");
    const lang: Lang =
      explicit === "en" || explicit === "ar"
        ? explicit
        : negotiatePublicLang({
            cookie: request.cookies.get(LANG_COOKIE)?.value,
            acceptLanguage: request.headers.get("accept-language"),
          });
    const url = request.nextUrl.clone();
    url.pathname = prefixedPublicPath(pathname, lang) ?? pathname;
    url.searchParams.delete("lang");
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "Accept-Language, Cookie");
    return response;
  }

  // Dynamic surfaces: explicit ?lang= honoured for this request
  // only (existing behaviour; app-entry links carry it).
  const langParam = searchParams.get("lang");
  if (langParam === "en" || langParam === "ar") {
    withLangCookie(requestHeaders, langParam);
  }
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
