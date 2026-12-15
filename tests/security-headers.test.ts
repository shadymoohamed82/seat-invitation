/**
 * Production security headers (eng round slice E).
 *
 * Before this round the only global header was Referrer-Policy:
 * pages could be framed by any site (clickjacking the dashboard
 * and door), browsers could MIME-sniff uploads/APIs, and unused
 * device APIs were not denied. These pins keep the set whole —
 * and keep HSTS off local http (localhost poisoning) and without
 * preload (no custom domain yet).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";

async function globalHeaders(): Promise<Map<string, string>> {
  const rules = await nextConfig.headers!();
  const rule = rules.find((r) => r.source === "/:path*");
  expect(rule, "global header rule missing").toBeDefined();
  return new Map(rule!.headers.map((h) => [h.key, h.value]));
}

afterEach(() => vi.unstubAllEnvs());

describe("global security headers", () => {
  it("keeps the credential-protecting referrer policy", async () => {
    expect((await globalHeaders()).get("Referrer-Policy")).toBe("no-referrer");
  });

  it("denies framing, sniffing and unused device APIs", async () => {
    const h = await globalHeaders();
    expect(h.get("X-Content-Type-Options")).toBe("nosniff");
    expect(h.get("X-Frame-Options")).toBe("DENY");
    expect(h.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(h.get("Content-Security-Policy")).toContain("base-uri 'self'");
    // Camera must stay available same-origin: the door QR scanner
    // uses getUserMedia. Everything else is denied outright.
    const pp = h.get("Permissions-Policy") ?? "";
    expect(pp).toContain("camera=(self)");
    expect(pp).toContain("microphone=()");
    expect(pp).toContain("geolocation=()");
    expect(pp).toContain("payment=()");
  });

  it("sends HSTS only on Vercel, never with preload", async () => {
    vi.stubEnv("VERCEL", "");
    expect((await globalHeaders()).has("Strict-Transport-Security")).toBe(false);
    vi.stubEnv("VERCEL", "1");
    const hsts = (await globalHeaders()).get("Strict-Transport-Security") ?? "";
    expect(hsts).toContain("max-age=63072000");
    expect(hsts).not.toContain("preload");
  });
});
