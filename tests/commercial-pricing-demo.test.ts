import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  COUPLE_FOUNDING_AMOUNTS,
  FOUNDING_AMOUNTS,
  MANUAL_FIRST_CHANNELS,
} from "@/lib/shared/pricing";
import { ACTIVATION_CHANNELS } from "@/features/access";
import { PUBLIC_PATHS } from "@/lib/shared/public-lang";
import { llmsTxt } from "@/lib/shared/seo";

// Approved 2026-12-21 hybrid shape; founding amounts approved
// by Shady 2026-12-22 11:15 EET. Founding test amounts, not
// final-forever prices; manual-first, no checkout/gateway claim,
// no lock flip, guest/door stay price-free.
describe("commercial pricing + demo journey", () => {
  it("founding amounts are the exact approved EGP amounts, headline complete", () => {
    expect(FOUNDING_AMOUNTS).toEqual([
      { id: "entry", amountEgp: 699, unit: "occasion", headline: false },
      { id: "complete", amountEgp: 1999, unit: "occasion", headline: true },
      { id: "done-for-you", amountEgp: 4999, unit: "total", headline: false },
      { id: "organizer", amountEgp: 2999, unit: "event", headline: false },
      { id: "venue", amountEgp: 2499, unit: "month-after-pilot", headline: false },
    ]);
    expect(COUPLE_FOUNDING_AMOUNTS.map((a) => a.id)).toEqual(["entry", "complete"]);
  });

  it("manual-first channels exist end to end (InstaPay + Vodafone Cash)", () => {
    expect(MANUAL_FIRST_CHANNELS).toEqual(["instapay", "vodafone-cash"]);
    for (const channel of MANUAL_FIRST_CHANNELS) {
      expect(ACTIVATION_CHANNELS).toContain(channel);
    }
    expect(en.activationChannelVodafoneCash).toBe("Vodafone Cash");
    expect(ar.activationChannelVodafoneCash).not.toMatch(/[A-Za-z]/);
    expect(en.activationStepPay).toContain("Vodafone Cash");
    expect(ar.activationStepPay).toContain("فودافون كاش");
    const client = readFileSync("src/app/events/[id]/open/OpenEventClient.tsx", "utf8");
    const operator = readFileSync("src/app/operator/OperatorClient.tsx", "utf8");
    expect(client).toContain("vodafone-cash");
    expect(operator).toContain("vodafone-cash");
  });

  it("pricing is a public path joined to sitemap/robots/llms sources", () => {
    expect(PUBLIC_PATHS).toContain("/pricing");
    const llms = llmsTxt();
    expect(llms).toContain("/pricing");
    for (const amount of FOUNDING_AMOUNTS) {
      const shown = amount.amountEgp.toLocaleString("en-US");
      expect(llms, amount.id).toContain(shown);
    }
    // Dictionary copies are pinned to the leaf: organizer, venue
    // and done-for-you amounts appear in both languages.
    for (const id of ["organizer", "venue", "done-for-you"] as const) {
      const shown = FOUNDING_AMOUNTS.find((a) => a.id === id)!.amountEgp.toLocaleString("en-US");
      expect(en.priceFoundingOrganizer, id).toContain(shown);
      expect(ar.priceFoundingOrganizer, id).toContain(shown);
    }
    expect(llms).toContain("founding");
    expect(llms).not.toContain("pricing is not published yet");
  });

  it("pricing page: free build/preview, exact amount before payment, no gateway claim", () => {
    expect(existsSync("src/app/pricing/page.tsx")).toBe(true);
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    expect(page).toContain("FOUNDING_AMOUNTS");
    expect(page).not.toContain("599");
    expect(page).not.toContain("test range");
    expect(page).not.toContain("نطاق اختبار");
    expect(page).toMatch(/free/i);
    expect(page).toContain("InstaPay");
    expect(page).toContain("Vodafone Cash");
    expect(page.toLowerCase()).not.toContain("checkout");
    expect(page.toLowerCase()).not.toContain("paymob");
  });

  it("landing leads with the wedding sample; organizer face is the demo proof (Design40)", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    const weddingAt = page.indexOf('sampleHrefFor("wedding", lang)'); // Coherence36 catalogue sample
    expect(weddingAt).toBeGreaterThan(-1);
    // Demo door links deleted; organizer face opens the demo view.
    expect(page).not.toContain("/invite/general/${demo.id}");
    expect(page).toContain("`/events/${demo.id}`");
    expect(page).toContain("As organizer");
    // Integrated operation named on the organizer face rows.
    for (const word of ["seats", "Entry code", "team"]) { // Product41: door row names entry code, QR not headline
      expect(page.toLowerCase()).toContain(word.toLowerCase());
    }
    expect(page).toContain('catalogueEntry("wedding")'); // Coherence36 one catalogue
    // Venue honesty after hero diet: the landing makes no
    // hall-twin or Vision claim at all — "Your hall, seat by
    // seat" is the whole claim, nothing to over-read.
    expect(page).toContain('"Your hall, seat by seat"');
    expect(page.toLowerCase()).not.toContain("stylised twin");
    expect(page.toLowerCase()).not.toContain("vision");
    expect(page.toLowerCase()).not.toContain("from a photo");
  });
});

describe("independent FIX review 2026-12-21", () => {
  it("pricing never claims payment opens an occasion while the lock is off", () => {
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    expect(page).not.toContain("then your occasion opens");
    expect(page).not.toContain("ready to open");
    expect(page).not.toContain("مناسبتك بتفتح");
    expect(page).toContain("nothing locks your occasion today");
    expect(page).toContain("مفيش حاجة مقفولة عليك النهاردة");
    const llms = llmsTxt();
    expect(llms).toContain("nothing is locked today");
  });

  it("funnel price copy never promises a guest-cap package the amounts do not name", () => {
    expect(en.pricePreviewFit).not.toMatch(/package covers/);
    expect(en.pricePreviewOver).not.toMatch(/largest package/);
    expect(ar.pricePreviewFit).not.toContain("باقة");
    expect(ar.pricePreviewOver).not.toContain("باقة");
  });

  it("landing wedding artefact stands without the demo row and Meridian stays quiet", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect(page).not.toContain("demo && demoVenue ?");
    expect(page).not.toContain("data-demo-organizer-cta");
    expect(page).toContain("<TemplateWorldPreview"); // Coherence36 catalogue depiction, no hand theme
  });

  it("3D legend renders once: SeatMap yields to Hall3DView in 3D mode", () => {
    const seatMap = readFileSync("src/components/SeatMap.tsx", "utf8");
    expect(seatMap).toContain('(showLegend || canvas) && mode !== "3d"');
    const view = readFileSync("src/components/hall3d/Hall3DView.tsx", "utf8");
    expect(view).not.toContain("(onSeatClick || (mySeatIds");
  });

  it("sample seat map follows dark mode like the guest hall", () => {
    const sample = readFileSync("src/components/templates/SampleSeatStep.tsx", "utf8");
    expect(sample).toContain("resolvedTheme");
    expect(sample).toContain("themeDark");
  });

  it("docs carry no stale pricing-undecided blockers", () => {
    for (const f of ["docs/flag-on-readiness.md", "docs/notes-checklist-20261215.md", "docs/market-readiness.md"]) {
      const doc = readFileSync(f, "utf8");
      expect(doc, f).not.toContain("pricing model decision (subscription vs");
      expect(doc, f).not.toContain("Plain price copy still waits");
      expect(doc, f).not.toContain("Pricing amounts and the domain name are deliberately NOT");
    }
  });
});
