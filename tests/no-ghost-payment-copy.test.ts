import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

// Pricing shape 2026-12-21, founding amounts + refund terms
// approved 2026-12-22, manual-first; still no checkout/gateway
// and lock off / no payment taken yet, so public copy states
// the approved terms with that truth and promises no payment
// action. Full terms pinned in tests/refund-terms.test.ts.
describe("no ghost payment copy", () => {
  it("help renders the shared approved refund terms, no payment action", () => {
    const help = readFileSync("src/app/help/page.tsx", "utf8");
    expect(help).toContain("RefundTerms");
    expect(help.toLowerCase()).not.toContain("checkout");
    // The honest answer stays: building/previewing are free,
    // exact amount confirmed before manual payment (/pricing).
    expect(help).toContain("journeyStepStartWhat");
  });
  it("dictionaries carry the approved refund terms in both languages", () => {
    for (const dict of [en, ar]) {
      expect(dict.trustRefundTitle.trim().length).toBeGreaterThan(0);
      expect(dict.trustRefundWhat.trim().length).toBeGreaterThan(0);
      expect(dict.trustRefundUnsent).toContain("14");
      expect(dict.trustRefundAfterSent).toContain("12");
    }
  });
});
