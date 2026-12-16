/**
 * CSP nonce round — policy construction pins.
 *
 * The full script-src policy lives in src/lib/shared/csp.ts and is
 * applied per request by src/middleware.ts. These tests pin the
 * security-critical shape so a future edit cannot silently widen
 * it: no 'unsafe-inline'/'unsafe-eval' for scripts in production,
 * the nonce actually present, and the data:/blob: allowances the
 * product genuinely needs (DB photos, QR data URLs, music, door
 * camera) — no more.
 */
import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  generateNonce,
  isValidNonce,
} from "@/lib/shared/csp";

const NONCE = "dGVzdC1ub25jZS12YWx1ZS0xMjM0";

function directives(policy: string): Map<string, string> {
  return new Map(
    policy.split("; ").map((d) => {
      const [name, ...rest] = d.split(" ");
      return [name, rest.join(" ")];
    }),
  );
}

describe("CSP policy construction", () => {
  it("script-src is nonce + strict-dynamic, never unsafe-inline/eval in prod", () => {
    const d = directives(buildContentSecurityPolicy(NONCE, { dev: false }));
    expect(d.get("script-src")).toBe(
      `'self' 'nonce-${NONCE}' 'strict-dynamic'`,
    );
    expect(d.get("script-src")).not.toContain("unsafe-inline");
    expect(d.get("script-src")).not.toContain("unsafe-eval");
  });

  it("dev adds unsafe-eval + HMR websockets, prod never does", () => {
    const dev = buildContentSecurityPolicy(NONCE, { dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
    const prod = buildContentSecurityPolicy(NONCE, { dev: false });
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toContain("ws:");
  });

  it("allows exactly the product's real asset behaviour", () => {
    const d = directives(buildContentSecurityPolicy(NONCE, { dev: false }));
    expect(d.get("default-src")).toBe("'self'");
    // DB-stored photos + QR canvas URLs are data:; previews blob:.
    expect(d.get("img-src")).toBe("'self' data: blob:");
    // Fontsource is self-hosted.
    expect(d.get("font-src")).toBe("'self' data:");
    // AI streaming + analytics beacons are same-origin only.
    expect(d.get("connect-src")).toBe("'self'");
    // Ceremony music /music/*.mp3; door camera blob:.
    expect(d.get("media-src")).toBe("'self' blob:");
    expect(d.get("worker-src")).toBe("'self' blob:");
    expect(d.get("object-src")).toBe("'none'");
    expect(d.get("frame-src")).toBe("'none'");
    expect(d.get("frame-ancestors")).toBe("'none'");
    expect(d.get("base-uri")).toBe("'self'");
    expect(d.get("form-action")).toBe("'self'");
    // Honest exception, pinned so it is a decision, not drift:
    // ~800 React style attributes + print/Scalar <style> elements.
    expect(d.get("style-src")).toBe("'self' 'unsafe-inline'");
  });

  it("no directive opens a remote origin", () => {
    const policy = buildContentSecurityPolicy(NONCE, { dev: false });
    expect(policy).not.toMatch(/https?:/);
    expect(policy).not.toContain("*");
  });

  it("refuses a malformed nonce instead of emitting a broken header", () => {
    expect(() => buildContentSecurityPolicy("x'; script-src *")).toThrow();
    expect(() => buildContentSecurityPolicy("short")).toThrow();
    expect(isValidNonce(NONCE)).toBe(true);
    expect(isValidNonce("has space in it......")).toBe(false);
  });

  it("generated nonces are valid and unique per request", () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(isValidNonce(a)).toBe(true);
    expect(a).not.toBe(b);
  });
});
