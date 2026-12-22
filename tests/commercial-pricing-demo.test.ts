import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  COUPLE_TEST_BANDS,
  MANUAL_FIRST_CHANNELS,
} from "@/lib/shared/pricing";
import { ACTIVATION_CHANNELS } from "@/features/access";
import { PUBLIC_PATHS } from "@/lib/shared/public-lang";
import { llmsTxt } from "@/lib/shared/seo";

// Approved 2026-12-21 22:09 EET: hybrid shape, EGP test bands
// (not final prices), manual-first activation. No checkout or
// gateway claim, no lock flip, guest/door stay price-free.
describe("commercial pricing + demo journey", () => {
  it("couple test bands are the approved EGP ranges, headline complete", () => {
    expect(COUPLE_TEST_BANDS).toEqual([
      { id: "entry", minEgp: 599, maxEgp: 799, headline: false },
      { id: "complete", minEgp: 1499, maxEgp: 2499, headline: true },
    ]);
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
    expect(llms).toContain("599");
    expect(llms).toContain("test bands");
    expect(llms).not.toContain("pricing is not published yet");
  });

  it("pricing page: free build/preview, exact amount before payment, no gateway claim", () => {
    expect(existsSync("src/app/pricing/page.tsx")).toBe(true);
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    expect(page).toContain("COUPLE_TEST_BANDS");
    expect(page).toMatch(/free/i);
    expect(page).toContain("InstaPay");
    expect(page).toContain("Vodafone Cash");
    expect(page.toLowerCase()).not.toContain("checkout");
    expect(page.toLowerCase()).not.toContain("paymob");
  });

  it("landing leads with the wedding sample; Meridian is a quiet line", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    const weddingAt = page.indexOf("/templates/sample/wedding");
    const meridianAt = page.indexOf("/invite/general/${demo.id}");
    expect(weddingAt).toBeGreaterThan(-1);
    expect(meridianAt).toBeGreaterThan(weddingAt);
    // Integrated journey named once on the quiet Meridian line.
    for (const word of ["seating", "meals", "QR", "team"]) {
      expect(page.toLowerCase()).toContain(word.toLowerCase());
    }
    expect(page).toContain("sampleNameWedding");
    // Venue hall-twin honesty: stylised twin, no Vision claim.
    expect(page.toLowerCase()).toContain("stylised twin");
    expect(page.toLowerCase()).not.toContain("vision");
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

  it("funnel price copy never promises a guest-cap package the bands do not name", () => {
    expect(en.pricePreviewFit).not.toMatch(/package covers/);
    expect(en.pricePreviewOver).not.toMatch(/largest package/);
    expect(ar.pricePreviewFit).not.toContain("باقة");
    expect(ar.pricePreviewOver).not.toContain("باقة");
  });

  it("landing wedding artefact stands without the demo row and Meridian stays quiet", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect(page).not.toContain("demo && demoVenue ?");
    expect(page).not.toContain("data-demo-organizer-cta");
    expect(page).toContain("HALL_IDENTITIES[0].themeLight");
  });

  it("3D legend renders once: SeatMap yields to Hall3DView in 3D mode", () => {
    const seatMap = readFileSync("src/components/SeatMap.tsx", "utf8");
    expect(seatMap).toContain('showLegend && mode !== "3d"');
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
