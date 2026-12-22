import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

// Pricing shape 2026-12-21, founding amounts 2026-12-22, manual-first;
// still no checkout/gateway and no decided refund terms, so
// public copy must not promise either.
describe("no ghost payment copy", () => {
  it("help page has no refunds section or payment action", () => {
    const help = readFileSync("src/app/help/page.tsx", "utf8");
    expect(help).not.toContain('id="refunds"');
    expect(help).not.toContain("trustRefund");
    // The honest answer stays: building/previewing are free,
    // exact amount confirmed before manual payment (/pricing).
    expect(help).toContain("journeyStepStartWhat");
  });
  it("dictionaries carry no refund promise in either language", () => {
    for (const dict of [en, ar]) {
      expect("trustRefundTitle" in dict).toBe(false);
      expect("trustRefundWhat" in dict).toBe(false);
    }
  });
});
