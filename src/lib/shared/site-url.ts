/**
 * Canonical site base for absolute URLs (canonical, hreflang,
 * JSON-LD, OG/metadataBase, robots sitemap line, sitemap entries).
 *
 * Host rules — the canonical host must be the stable production
 * domain, never a per-deployment host:
 * - NEXT_PUBLIC_SITE_URL, when set to a real absolute URL, wins:
 *   it is the operator's explicit canonical (e.g. a future custom
 *   domain). It is normalised to its origin. A loopback or invalid
 *   value is ignored in production so a copied local .env can
 *   never make localhost the canonical host.
 * - Otherwise VERCEL_PROJECT_PRODUCTION_URL: Vercel's stable
 *   production domain (shortest custom domain, else the project's
 *   vercel.app domain), set on preview deployments too — so a
 *   preview canonicalises to production, as it should.
 * - The per-deployment host variable is deliberately never read:
 *   it is unique to each deployment
 *   (seat-invitation-<hash>-<scope>.vercel.app), production
 *   included, so using it made every canonical signal point at a
 *   throwaway deployment URL that changes on each push.
 * - Fallback is the known production domain, so local/CI runs
 *   still emit the real canonical host.
 */
export const CANONICAL_SITE_BASE = "https://seat-invitation.vercel.app";

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "0.0.0.0"
  );
}

function explicitBase(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (process.env.VERCEL_ENV === "production") {
    if (isLoopback(url.hostname)) return null;
    url.protocol = "https:";
  }
  return url.origin;
}

function productionBase(): string | null {
  const raw = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (!raw) return null;
  // Vercel provides a bare host; tolerate a scheme/path if copied in.
  const host = raw.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || isLoopback(host)) return null;
  return `https://${host}`;
}

export function siteBase(): string {
  return explicitBase() ?? productionBase() ?? CANONICAL_SITE_BASE;
}
