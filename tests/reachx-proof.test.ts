import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** ReachX lesson, study never copy: framed real work + trust
 *  facts. Pins honesty — no invented proof may enter landing. */
describe("landing proof: framed sample, honest trust", () => {
  const page = read("src/app/page.tsx");
  const landing = page + read("src/components/design/TwoFaceArtefact.tsx"); // Design40 hero in artefact
  const en = read("src/lib/i18n/en.ts");
  const ar = read("src/lib/i18n/ar.ts");
  const css = read("src/app/identity.css");

  it("sample artefact sits in the arch proof frame, once", () => {
    expect(page.split("data-proof-frame").length - 1).toBe(1);
    expect(page.split("data-proof-trust").length - 1).toBe(0); // Transform1
    expect(css).toContain(".proof-frame");
    expect(css).toContain("border-radius:999px 999px 20px 20px");
  });

  it("demo explained once, no repeating trust row (Transform1)", () => {
    expect(page).not.toContain("landingProof");
    // Explained exactly once, under the artefact. The hero
    // sample is static (nothing recorded), so "resets every
    // day" no longer belongs on the landing; that truth now
    // sits at the point of change — the demo banner inside
    // the organizer demo itself (both dicts).
    expect(landing.split("data-demo-explained").length - 1).toBe(1);
    expect(page).toContain("A sample night — try both sides; nothing is recorded.");
    expect(page).toContain("ليلة تجريبية — جرّب الناحيتين، ومفيش حاجة بتتسجّل.");
    expect(en).toContain("Anything you change here resets every day.");
    expect(ar).toContain("بيتصفّر كل يوم");
    expect(page.toLowerCase()).not.toMatch(/discount|% off|testimonial/);
  });

  it("no invented social proof, scarcity or rival primary", () => {
    const lower = page.toLowerCase();
    for (const banned of ["testimonial", "trusted by", "first 50", "reachx"]) {
      expect(lower).not.toContain(banned);
    }
    expect(landing.split("landing-secondary-cta").length - 1).toBe(0); // Design40 quiet text sample link
    expect(landing.split("data-demo-guest-cta").length - 1).toBe(1);
    // CI362 root fix: pin was stale (zero gold) vs the landed
    // one-gold-primary landing pinned by check5/check7/agentic3.
    // Intent is "no rival primary": exactly one btn-primary.
    expect(landing.split("btn-primary").length - 1).toBe(1);
  });
});
