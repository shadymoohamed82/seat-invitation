import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/types";
import {
  AA_TEXT, DESIGN_PATTERNS, isDesignIntent, proposeDesigns,
  reviewDesignProposal, reviewDesignSet, sanitizeDesignChoice,
  shapeSignatureOf, type DesignProposal, type DesignTaste,
} from "@/lib/agent-design";

const TASTES: DesignTaste[] = [
  { occasion: "wedding", mood: "romantic", formality: "formal",
    currentDesignId: "arch-ivory" },
  { occasion: "wedding", mood: "night", currentDesignId: "winter-arch" },
  { occasion: "henna", mood: "warm", formality: "playful",
    currentDesignId: "garden-dusk" },
  { occasion: "conference", mood: "minimal",
    currentDesignId: "quiet-line" },
  { occasion: "katb-kitab", language: "ar" },
  { occasion: "birthday", count: 2 },
];

describe("agent design studio (deterministic, approval-bound)", () => {
  it("offers 2-3 distinct alternatives, never the disliked design", () => {
    for (const taste of TASTES) {
      const out = proposeDesigns(taste);
      expect(out.length).toBe(taste.count ?? 3);
      expect(reviewDesignSet(out, taste.currentDesignId))
        .toEqual({ ok: true, issues: [] });
      const sigs = new Set(out.map((p) => p.shapeSignature));
      expect(sigs.size).toBe(out.length);
      for (const p of out) {
        expect(p.patternId).not.toBe(taste.currentDesignId);
        expect(p.catalogueId).not.toBe(taste.currentDesignId);
        expect(p.shapeSignature).toBe(shapeSignatureOf(p));
      }
    }
  });

  it("distinctness is shape, not colour: rituals/layouts/motifs differ", () => {
    const out = proposeDesigns(TASTES[0]);
    expect(new Set(out.map((p) => p.ritual)).size).toBe(out.length);
    expect(new Set(out.map((p) => p.layout)).size).toBe(out.length);
    expect(new Set(out.map((p) => p.motif)).size).toBe(out.length);
  });

  it("every text pair in every pattern passes WCAG AA", () => {
    for (const taste of TASTES) {
      for (const p of proposeDesigns(taste)) {
        const { theme, accentText } = p.tokens;
        for (const [fg, bg] of [
          [theme.ink, theme.bg], [theme.ink, theme.surface],
          [theme.muted, theme.bg], [theme.muted, theme.surface],
          [accentText, theme.bg], [accentText, theme.surface],
        ]) expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA_TEXT);
        const a = p.tokens.allocation;
        expect(a.ground + a.support + a.accent).toBe(100);
        expect(a.accent).toBeLessThanOrEqual(10);
      }
    }
    expect(DESIGN_PATTERNS.length).toBeGreaterThanOrEqual(8);
  });

  it("EN/AR purity, Arabic-safe type, reduced motion, no internal copy", () => {
    for (const p of proposeDesigns(TASTES[0])) {
      expect(p.name.en).not.toMatch(/[\u0600-\u06FF]/);
      expect(p.name.ar).toMatch(/[\u0600-\u06FF]/);
      expect(p.name.ar).not.toMatch(/[A-Za-z]/);
      expect(p.whyItFits.ar).not.toMatch(/[A-Za-z]/);
      expect(p.whatChanges.en.length).toBeGreaterThan(0);
      expect(p.whatChanges.ar.length).toBe(p.whatChanges.en.length);
      expect(p.tokens.typePairing.arabicLetterSpacing).toBe(0);
      expect(p.tokens.typePairing.arabicUppercase).toBe(false);
      expect(p.tokens.typePairing.rtl).toBe(true);
      expect(p.tokens.reducedMotion).toBe("still");
      const copy = JSON.stringify([p.name, p.whyItFits, p.whatChanges]);
      expect(copy).not.toMatch(/price|lock|register|\bqr\b/i);
    }
  });

  it("deterministic: same input, same output; taste steers ranking", () => {
    expect(proposeDesigns(TASTES[0])).toEqual(proposeDesigns(TASTES[0]));
    const night = proposeDesigns({ occasion: "wedding", mood: "night",
      currentDesignId: "arch-ivory" });
    expect(night[0].groundTone).toBe("dark");
    const garden = proposeDesigns({ occasion: "wedding", mood: "garden",
      currentDesignId: "arch-ivory" });
    expect(garden.map((p) => p.patternId)).toContain("olive-manuscript");
  });

  it("approval-bound shape: inert data, human applies via settings", () => {
    for (const p of proposeDesigns(TASTES[0])) {
      expect(p.requiresHumanAction).toBe(true);
      expect(p.autoApply).toBe(false);
      expect(p.applyVia).toBe("organizer-approval-settings");
      expect(p.distinctElement).toBe("couple-names");
      expect(p.nextStep).toBe("open-then-reply");
    }
  });

  it("self-review refuses recolour, duplicate, low contrast, bad copy", () => {
    const [good] = proposeDesigns(TASTES[0]);
    const clone = (over: Partial<DesignProposal>): DesignProposal =>
      ({ ...good, ...over });
    // Same shape as current (arch-ivory = seal-envelope), new colours.
    const recolour = clone({
      patternId: "seal-envelope-recolour", catalogueId: null,
      ritual: "tap-the-seal", layout: "centered-arch", motif: "arch",
      nameStyle: "script", seal: "round", groundTone: "light",
    });
    recolour.shapeSignature = shapeSignatureOf(recolour);
    expect(reviewDesignProposal(recolour, "arch-ivory").issues)
      .toContain("SAME_SHAPE_RECOLOUR");
    expect(reviewDesignProposal(
      clone({ patternId: "seal-envelope", catalogueId: "arch-ivory" }),
      "arch-ivory").issues).toContain("DUPLICATE_OF_CURRENT");
    const pale = clone({ tokens: { ...good.tokens,
      theme: { ...good.tokens.theme, ink: good.tokens.theme.bg } } });
    expect(reviewDesignProposal(pale).issues.join())
      .toMatch(/LOW_CONTRAST/);
    expect(reviewDesignProposal(clone({
      name: { en: good.name.en, ar: "" } })).issues)
      .toContain("AR_NOT_PURE");
    expect(reviewDesignProposal(clone({
      whyItFits: { en: "No QR needed", ar: good.whyItFits.ar },
    })).issues).toContain("FORBIDDEN_COPY");
    expect(reviewDesignProposal(clone({
      autoApply: true as never })).issues)
      .toContain("NOT_APPROVAL_BOUND");
    expect(reviewDesignSet([good, good]).ok).toBe(false);
  });

  it("model may only choose among validated proposals, never free-form", () => {
    const out = proposeDesigns(TASTES[0]);
    expect(sanitizeDesignChoice({ patternId: out[1].patternId }, out))
      .toBe(out[1]);
    expect(sanitizeDesignChoice({ patternId: "invented" }, out)).toBeNull();
    expect(sanitizeDesignChoice({ css: "body{color:red}" }, out)).toBeNull();
    expect(sanitizeDesignChoice(null, out)).toBeNull();
  });

  it("design intent is recognised in EN and AR, other intents are not", () => {
    expect(isDesignIntent("we don't like this design")).toBe(true);
    expect(isDesignIntent("مش عاجبنا شكل الدعوة")).toBe(true);
    expect(isDesignIntent("how many confirmed?")).toBe(false);
  });
});
