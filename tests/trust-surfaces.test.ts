/**
 * Trust surfaces (Slice B, check2): /privacy + /help exist, are linked where a customer looks, and invent
 * nothing — no price, no email/address in copy; contact is the
 * env-gated support-contact leaf only.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const trustKeys = Object.keys(en).filter((k) => k.startsWith("trust")) as (keyof typeof en)[];

describe("trust copy", () => {
  it("every trust key exists in both languages, non-empty", () => {
    expect(trustKeys.length).toBeGreaterThan(20);
    for (const k of trustKeys) {
      expect(en[k].trim().length, `en.${k}`).toBeGreaterThan(0);
      expect(ar[k].trim().length, `ar.${k}`).toBeGreaterThan(0);
    }
  });

  it("invents no price, email or address in either language", () => {
    for (const dict of [en, ar]) {
      for (const k of trustKeys) {
        expect(dict[k], k).not.toMatch(/@|\$|€|£|\bEGP\b|\bUSD\b|wa\.me/);
      }
    }
  });

  it("refund terms approved 2026-12-22, lock-off truth stated", () => {
    expect(en.trustRefundWhat).toContain("No payment is taken here yet");
    expect(ar.trustRefundWhat).not.toMatch(/[A-Za-z]/);
    expect(en.trustRefundUnsent).toContain("14");
    expect(ar.trustRefundAfterSent).toContain("12");
  });
});

describe("trust wiring", () => {
  const read = (p: string) => readFileSync(p, "utf8");

  it("routes render through the shared shell with env-gated contact", () => {
    expect(read("src/app/privacy/page.tsx")).toContain("TrustShell");
    expect(read("src/app/help/page.tsx")).toContain("RefundTerms");
    const chrome = read("src/components/trust/TrustChrome.tsx");
    expect(chrome).toContain("supportContact()");
    expect(chrome).toContain("hasSupportContact");
    expect(chrome).not.toMatch(/mailto:[a-z]/); // no hardcoded address
  });

  it("linked from landing footer, signed-out home and sign-in form", () => {
    // Coherence36: landing delegates to the one PublicFooter.
    expect(read("src/app/page.tsx")).toContain("<PublicFooter");
    for (const p of ["src/components/design/PublicFooter.tsx", "src/app/home/page.tsx", "src/app/home/HomeSignInForm.tsx"]) {
      expect(read(p), p).toContain('localizedHref("/privacy", lang)');
      expect(read(p), p).toContain('localizedHref("/help", lang)');
    }
  });

  it("sign-in form submits on Enter and states the password rule up front", () => {
    const form = read("src/app/home/HomeSignInForm.tsx");
    expect(form).toContain("<form");
    expect(form).toContain('type="submit"');
    expect(form).toContain("trustPasswordHint");
    expect(form).toContain("trustCreateDisabledWhy");
  });
});
