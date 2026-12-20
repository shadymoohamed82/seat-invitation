import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

// Audit 2026-12-20: no payment system exists and pricing is
// undecided, so public copy must not promise payments/refunds.
describe("no ghost payment copy", () => {
  it("help page has no refunds section or payment action", () => {
    const help = readFileSync("src/app/help/page.tsx", "utf8");
    expect(help).not.toContain('id="refunds"');
    expect(help).not.toContain("trustRefund");
    // The honest answer stays: preparing costs nothing.
    expect(help).toContain("journeyStepStartWhat");
  });
  it("dictionaries carry no refund promise in either language", () => {
    for (const dict of [en, ar]) {
      expect("trustRefundTitle" in dict).toBe(false);
      expect("trustRefundWhat" in dict).toBe(false);
    }
  });
});
