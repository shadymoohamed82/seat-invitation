import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { llmsTxt } from "@/lib/shared/seo";
import {
  REFUND_CREDIT_MONTHS,
  REFUND_UNSENT_WINDOW_DAYS,
  refundPolicy,
} from "@/lib/shared/refund-policy";

// Refund terms approved by Shady 2026-12-22: full before publish;
// full within 14 days of paying if unsent to guests; after
// sending, free postponement on the same link/entitlement or
// 12-month credit on cancellation; full on material platform
// failure. Lock off, no payment taken yet, operator-manual
// execution — nothing auto-refunds or auto-sends, guests stay
// protected whatever the money does.
const base = { confirmedGuests: 0, checkedIn: false, invitationsOpened: false };

describe("refund policy — approved terms, verified facts only", () => {
  it("constants are the approved 14 days / 12 months", () => {
    expect(REFUND_UNSENT_WINDOW_DAYS).toBe(14);
    expect(REFUND_CREDIT_MONTHS).toBe(12);
  });

  it("full before publish", () => {
    expect(refundPolicy({ ...base, phase: "available" })).toMatchObject({
      passOutcome: "refunded", moneyOutcome: "full_refund",
      guestAccess: "not_open", hostEditing: "open",
    });
  });

  it("full within 14 days of paying while unsent — day 14 in, day 15 not promised", () => {
    expect(refundPolicy({
      ...base, phase: "published", sentToGuests: false, daysSincePayment: 14,
    })).toMatchObject({ passOutcome: "refunded", moneyOutcome: "full_refund" });
    expect(refundPolicy({
      ...base, phase: "cancelled", sentToGuests: false, daysSincePayment: 3,
    })).toMatchObject({ passOutcome: "refunded", moneyOutcome: "full_refund" });
    const late = refundPolicy({
      ...base, phase: "published", sentToGuests: false, daysSincePayment: 15,
    });
    expect(late.moneyOutcome).not.toBe("full_refund");
    expect(late.passOutcome).toBe("operator_decision");
  });

  it("after sending: postponement or 12-month credit, never an auto cash refund", () => {
    for (const phase of ["published", "cancelled"] as const) {
      expect(refundPolicy({
        ...base, phase, sentToGuests: true, daysSincePayment: 1,
      })).toMatchObject({
        passOutcome: "operator_decision",
        moneyOutcome: "postponement_or_credit", creditMonths: 12,
      });
    }
    // Guests holding live invitations proves sending, whatever is claimed.
    expect(refundPolicy({
      phase: "published", confirmedGuests: 5, checkedIn: false,
      invitationsOpened: true, sentToGuests: false, daysSincePayment: 1,
    })).toMatchObject({
      moneyOutcome: "postponement_or_credit", guestAccess: "protected",
    });
  });

  it("unknown sent/payment facts never auto-refund — operator verifies by hand", () => {
    expect(refundPolicy({ ...base, phase: "published" })).toMatchObject({
      passOutcome: "operator_decision", moneyOutcome: "operator_decision",
    });
    expect(refundPolicy({ ...base, phase: "cancelled" }).passOutcome)
      .toBe("operator_decision");
  });

  it("material platform failure is a full refund even after sending / the night", () => {
    expect(refundPolicy({
      phase: "consumed", confirmedGuests: 40, checkedIn: true,
      invitationsOpened: true, sentToGuests: true, daysSincePayment: 60,
      materialPlatformFailure: true,
    })).toMatchObject({
      passOutcome: "refunded", moneyOutcome: "full_refund",
      guestAccess: "protected",
    });
  });

  it("a night that happened without platform failure is spent", () => {
    expect(refundPolicy({
      phase: "consumed", confirmedGuests: 40, checkedIn: true,
      invitationsOpened: true, sentToGuests: true,
    })).toMatchObject({ passOutcome: "spent", moneyOutcome: "spent" });
  });
});

describe("refund copy — one source, pricing + help, EN/AR purity", () => {
  const keys = [
    "trustRefundTitle", "trustRefundWhat", "trustRefundBeforePublish",
    "trustRefundUnsent", "trustRefundAfterSent", "trustRefundPlatformFailure",
  ] as const;

  it("both dictionaries carry the approved terms and the lock-off truth", () => {
    for (const dict of [en, ar]) {
      for (const k of keys) expect(dict[k].trim().length, k).toBeGreaterThan(0);
      expect(dict.trustRefundUnsent).toContain("14");
      expect(dict.trustRefundAfterSent).toContain("12");
    }
    expect(en.trustRefundWhat).toContain("No payment is taken here yet");
    expect(en.trustRefundWhat).toContain("nothing is refunded or sent automatically");
    expect(en.trustRefundBeforePublish).toContain("full refund");
    expect(en.trustRefundAfterSent).toContain("same link");
    expect(en.trustRefundPlatformFailure).toContain("full refund");
    // Arabic purity: no Latin letters in the refund copy.
    for (const k of keys) expect(ar[k], k).not.toMatch(/[A-Za-z]/);
  });

  it("pricing and help render the same shared terms; no checkout claim", () => {
    expect(existsSync("src/components/trust/RefundTerms.tsx")).toBe(true);
    for (const p of ["src/app/pricing/page.tsx", "src/app/help/page.tsx"]) {
      const src = readFileSync(p, "utf8");
      expect(src, p).toContain("RefundTerms");
      expect(src.toLowerCase(), p).not.toContain("checkout");
    }
    const shared = readFileSync("src/components/trust/RefundTerms.tsx", "utf8");
    expect(shared).toContain('id="refunds"');
    for (const k of keys) expect(shared, k).toContain(k);
  });

  it("llms.txt states the same terms for AI search", () => {
    const llms = llmsTxt();
    expect(llms).toContain("full before publish");
    expect(llms).toContain("14 days of paying if unsent");
    expect(llms).toContain("12-month credit");
    expect(llms).toContain("material platform failure");
  });

  it("guest and door surfaces never carry refund/price copy", () => {
    for (const p of [
      "src/app/invite/general/[id]/page.tsx",
      "src/app/door/page.tsx",
      "src/app/checkin/page.tsx",
    ]) {
      if (!existsSync(p)) continue;
      expect(readFileSync(p, "utf8"), p).not.toContain("trustRefund");
    }
  });

  it("docs no longer call refund terms undecided", () => {
    for (const f of [
      "docs/activation-runbook.md", "docs/business-model.md",
      "docs/market-readiness.md", "CHANGELOG.md",
    ]) {
      const doc = readFileSync(f, "utf8");
      expect(doc, f).not.toContain("no refund terms");
      expect(doc, f).not.toContain("refund promise is made");
      expect(doc, f).not.toContain("PROPOSED, not decided");
    }
    expect(readFileSync("docs/activation-runbook.md", "utf8"))
      .toContain("14 days");
  });
});
