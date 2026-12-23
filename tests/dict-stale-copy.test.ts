/**
 * Lane D — dictionary stale/copy audit (2026-12-23).
 *
 * Method: every key checked as a whole word against src/ + tests/ +
 * scripts/ (dictionaries excluded, comments stripped for the code
 * count). 3,102 keys per language, EN/AR parity exact, 0 keys with
 * zero references everywhere, 71 test-only keys kept (deleting them
 * means rewriting those proofs — separate slice, as in transform5).
 * The one constructed family is ai-classify's `aiPanel` + Capitalised
 * chip key; every other dict[...] site reads a literal keyof-Dict
 * table, so the word check already keeps those keys.
 *
 * Proven dead in code: mealRequired — its only mention outside the
 * dictionaries is a comment in tests/settings-seatless.test.ts saying
 * the refusal is gone. Deleted here, en+ar pair.
 *
 * Stale/ghost copy fixed at the value (root), not the render site:
 * - ar rulesOverlapWarning repeated {c}; the call site replaces each
 *   placeholder once, so Arabic organizers saw a literal "{c}".
 * - doorModeNameListHelp led with internal state ("No QR needed" /
 *   "من غير QR"); now says what happens instead.
 * - homeTeamOff explained a flag ("aren't open for you yet"); now
 *   only the organizer-true reassurance remains.
 * - accountDataExportWhat promised "secret links" stay out of the
 *   export — the secret host link is not a mechanism any more.
 * - heroDemoWhat still sold the "sample dinner"; the demo leads with
 *   the wedding invitation now (Meridian demoted 2026-12-21).
 *
 * Reviewed and deliberately kept: founding amounts in
 * priceFoundingOrganizer (framed by pricePreviewExact directly below
 * it: not final prices, no payment taken yet), activationStepPay
 * (manual process by arrangement, same framing above it),
 * secretNotForward/demoClaimWhat (HostAccessPanel still renders
 * that legacy surface today — copy must match the surface that
 * exists; removing the surface is not a dictionary edit),
 * guestCountNote/seatingOffRefused AR placeholder subsets (Arabic
 * count grammar: the fixed noun is correct where seatNoun's form
 * would not be).
 */
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const enKeys = Object.keys(en);
const arKeys = Object.keys(ar);
const placeholders = (s: string) =>
  [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

describe("dictionary parity", () => {
  it("EN and AR carry exactly the same keys, none empty", () => {
    expect(enKeys.length).toBeGreaterThan(3000);
    expect([...arKeys].sort()).toEqual([...enKeys].sort());
    for (const k of enKeys) {
      expect(en[k as keyof typeof en].trim(), `en.${k}`).not.toBe("");
      expect(ar[k as keyof typeof ar].trim(), `ar.${k}`).not.toBe("");
    }
  });

  it("placeholder sets match per key, except the two Arabic-grammar subsets", () => {
    // guestCountNote: AR fixes the noun ("فيها {seats} مقعد" is the
    // correct form for hall sizes; seatNoun(ar) would give مقاعد).
    // seatingOffRefused: AR puts the count in parentheses after a
    // fixed plural noun, so {seatWord} has no slot.
    const SUBSET_OK = new Set(["guestCountNote", "seatingOffRefused"]);
    for (const k of enKeys) {
      const e = [...new Set(placeholders(en[k as keyof typeof en]))].sort();
      const a = [...new Set(placeholders(ar[k as keyof typeof ar]))].sort();
      if (SUBSET_OK.has(k)) {
        // The exception must stay real: if AR gains the placeholders,
        // remove the key from SUBSET_OK instead of letting it rot.
        expect(a, k).not.toEqual(e);
        expect(a.every((p) => e.includes(p)), k).toBe(true);
      } else {
        expect(a, k).toEqual(e);
      }
    }
  });

  it("a placeholder repeats only where the call site replaces every occurrence", () => {
    // vipGroupExplain/guestRevokeConfirm/visionLongCountClamp use
    // replaceAll; dialWorkload replaces {count} twice;
    // aiCreatePastDate fills the two {date} slots with different
    // dates on purpose. Any other repeat renders literally.
    const REPEAT_OK = new Set([
      "vipGroupExplain",
      "dialWorkload",
      "visionLongCountClamp",
      "aiCreatePastDate",
      "guestRevokeConfirm",
    ]);
    for (const [lang, dict] of [["en", en], ["ar", ar]] as const) {
      for (const k of enKeys) {
        const ph = placeholders(dict[k as keyof typeof dict]);
        const dup = ph.filter((p, i) => ph.indexOf(p) !== i);
        if (dup.length > 0) {
          expect(REPEAT_OK.has(k), `${lang}.${k} repeats {${dup[0]}}`).toBe(true);
        }
      }
    }
  });
});

describe("dictionary stale copy", () => {
  it("the proven-dead mealRequired pair is gone", () => {
    expect("mealRequired" in en).toBe(false);
    expect("mealRequired" in ar).toBe(false);
  });

  it("no value carries a stale claim", () => {
    const STALE: [string, RegExp][] = [
      ["PIN in a URL", /\?pin=/i],
      ["internal-state ghost", /no QR needed|من غير QR/i],
      ["secret-link mechanism", /secret links|الروابط السرية/i],
      ["demoted demo lead", /sample dinner|نموذج العشاء/i],
      ["flag-off explanation", /aren't open for you yet|لسه مش متاحة ليك/i],
      ["coming soon", /coming soon/i],
      ["free forever", /free forever|مجاني للأبد/i],
      ["guaranteed outcome", /\bguaranteed\b|مضمون/i],
      ["axe/CI claim in user copy", /\baxe\b|CI is green/i],
      ["RSVP left as an open decision", /RSVP (policy|decision) (is )?(pending|undecided)/i],
      ["email promised before a sender exists", /check your (email|inbox)|we('ll| will) email you/i],
    ];
    for (const [lang, dict] of [["en", en], ["ar", ar]] as const) {
      for (const k of enKeys) {
        const v = dict[k as keyof typeof dict];
        for (const [label, re] of STALE) {
          expect(re.test(v), `${lang}.${k} (${label}): ${v}`).toBe(false);
        }
      }
    }
  });

  it("pricing copy keeps its honesty anchors while pricing is deferred", () => {
    expect(en.pricePreviewExact).toContain("not final prices");
    expect(en.pricePreviewExact).toContain("no payment is taken");
    expect(ar.pricePreviewExact).toContain("مش أسعار نهائية");
    expect(ar.pricePreviewExact).toContain("مفيش دفع");
    expect(en.trustRefundWhat).toContain("No payment is taken here yet");
    expect(ar.trustRefundWhat).toContain("مفيش دفع بيتم هنا لسه");
  });

  it("language purity: EN has no Arabic script, AR Latin is brand/format only", () => {
    for (const k of enKeys) {
      expect(/[\u0600-\u06FF]/.test(en[k as keyof typeof en]), `en.${k}`).toBe(false);
    }
    const strip = (s: string) =>
      s.replace(
        /WhatsApp|Seat Invitation|Google|Microsoft|JPG|PNG|WebP|QR|PIN|QW-XXXX-XX|\{(?:\w+)\}|\.(?:xlsx|xlsb|xls|ods|csv|tsv|ics|pdf)\b/g,
        "",
      );
    for (const k of enKeys) {
      expect(/[A-Za-z]{3,}/.test(strip(ar[k as keyof typeof ar])), `ar.${k}: ${ar[k as keyof typeof ar]}`).toBe(false);
    }
  });
});
