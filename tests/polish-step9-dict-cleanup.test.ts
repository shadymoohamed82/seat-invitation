/**
 * Step 9 polish (item 3) — dead dictionary keys from Steps 7–8.
 *
 * DELETED (evidence: `grep -rnw` over src + tests + scripts finds no
 * code reference — only a comment):
 * - homeGuideStep1..5 — the old "How it works" host steps, replaced
 *   in Step 7 (F P1) by the 4-frame guest journey (homeJourney*).
 *   The only hit is the comment in src/app/page.tsx:176 saying they
 *   "stay in the dictionary" — a comment, not a use. (That comment
 *   itself lives in a file outside this round's ownership; the
 *   coordinator owns the one-line comment update.)
 * - exploreDemoWhat — the demo explainer line; no reader anywhere.
 * - viewPhoto / hidePhoto — the photo thumbnail toggle copy; the
 *   Step 8 photo-parity change (P9) renders the banner without them.
 *
 * KEPT (evidence: still referenced, so the task's own rule keeps
 * them): checkInStep1/2/3 — tests/m7-fix-seatless-copy.test.ts
 * reads them (value pin at :225, absence assertions at :508-523) to
 * prove the old numbered how-to never renders. Deleting them would
 * mean rewriting that proof; the keys are harmless in the dict.
 *
 * The Dict type is `{ [K in keyof typeof en]: string }`, so deleting
 * from en.ts removes the keys from the type and ar.ts must drop the
 * same keys or typecheck fails — that is the completeness proof,
 * alongside the suite's language-purity tests.
 */
import { describe, expect, it } from "vitest";
import { dicts } from "@/lib/i18n";

const DEAD = [
  "homeGuideStep1",
  "homeGuideStep2",
  "homeGuideStep3",
  "homeGuideStep4",
  "homeGuideStep5",
  "exploreDemoWhat",
  "viewPhoto",
  "hidePhoto",
] as const;

const KEPT = ["checkInStep1", "checkInStep2", "checkInStep3"] as const;

describe("Step 9 item 3 — dead Step 7–8 dict keys are gone", () => {
  it.each(DEAD)("'%s' is absent from both dictionaries", (key) => {
    expect(key in dicts.en).toBe(false);
    expect(key in dicts.ar).toBe(false);
  });

  it.each(KEPT)("'%s' stays — tests/m7 still reads it", (key) => {
    expect(key in dicts.en).toBe(true);
    expect(key in dicts.ar).toBe(true);
  });

  it("every English key still has an Arabic twin (no half-deletion)", () => {
    const enKeys = Object.keys(dicts.en).sort();
    const arKeys = Object.keys(dicts.ar).sort();
    expect(arKeys).toEqual(enKeys);
  });

  // R13b: the `pending` label is short enough to fit the
  // 2-column stat grid at 390px without wrapping mid-phrase.
  // "Waiting for a reply" measured ~194px against ~141px of
  // content width at 11px + 0.28em tracking; "Awaiting reply"
  // is ~135px. AR was already short ("بانتظار الرد") and stays.
  it("R13b: pending label is short enough for one line in the stat grid", () => {
    expect(dicts.en.pending).toBe("Awaiting reply");
    expect(dicts.en.pending.length).toBeLessThanOrEqual(14);
    expect(dicts.ar.pending).toBe("بانتظار الرد");
  });
});
