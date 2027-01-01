import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Beauty round 2026-12-15: Shady — invitation shape ugly, not real
 * creativity. Research-first (Mithaq/Farhetna/Koroty sealed object,
 * vellum veil, arch die-cut, oversized names) + Waheed gate.
 * Pins the material layer so it cannot silently regress to a
 * plain card, and motion stays reduced-motion safe.
 */
const tsx = readFileSync("src/components/invite/WeddingCeremony.tsx", "utf8")
  + readFileSync("src/components/invite/WeddingSealedEnvelope.tsx", "utf8"); // envelope extracted 2026-12-20
const css = readFileSync("src/components/invite/wedding-ceremony.module.css", "utf8");

describe("wedding invitation beauty round", () => {
  it("sealed cover is a vellum photo veil with wax seal on its boundary", () => {
    expect(tsx).toContain("styles.veil");
    expect(tsx).toContain("styles.sealWax");
    expect(tsx).toContain("styles.tapPill");
    expect(css).toContain(".sealWax");
    expect(css).not.toContain(".foil"); // Product41 foil layer deleted, wax seal carries it
  });

  it("sections are framed arch cards, gallery photos arch-shaped", () => {
    expect(tsx.match(/sectionFrame/g)?.length).toBeGreaterThanOrEqual(4);
    expect(css).toContain(".sectionFrame");
    expect(css).toContain(".archPhoto");
  });

  it("still by default: no petals, no breathing seal (plan §3.7)", () => {
    // Design lane C deleted the infinite seal pulse, ken-burns
    // drift and falling petals — calm is the material. The seal
    // crack stays one-shot and reduced-motion stills it.
    expect(css).not.toContain(".petal");
    expect(css).not.toContain("sealPulse");
    expect(css).not.toContain("kenburns");
    const reduced = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(reduced).toContain("animation: none");
  });
});
