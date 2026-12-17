import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** ReachX lesson, study never copy: framed real work + trust
 *  facts. Pins honesty — no invented proof may enter landing. */
describe("landing proof: framed sample, honest trust", () => {
  const page = read("src/app/page.tsx");
  const en = read("src/lib/i18n/en.ts");
  const ar = read("src/lib/i18n/ar.ts");
  const css = read("src/app/identity.css");

  it("sample artefact sits in the arch proof frame, once", () => {
    expect(page.split("data-proof-frame").length - 1).toBe(1);
    expect(page.split("data-proof-trust").length - 1).toBe(1);
    expect(css).toContain(".proof-frame");
    expect(css).toContain("border-radius:999px 999px 20px 20px");
  });

  it("trust row states the three verifiable facts EN+AR", () => {
    for (const k of ["landingProofNoAccount", "landingProofSampleLabelled", "landingProofResets"]) {
      expect(page).toContain(`dict.${k}`);
      expect(en).toContain(`${k}:`);
      expect(ar).toContain(`${k}:`);
    }
    expect(en).toContain("No account needed to look around");
    expect(en).toContain("Sample guests are labelled as samples");
  });

  it("no invented social proof, scarcity or rival primary", () => {
    const lower = page.toLowerCase();
    for (const banned of ["testimonial", "trusted by", "first 50", "reachx"]) {
      expect(lower).not.toContain(banned);
    }
    expect(page.split("landing-secondary-cta").length - 1).toBe(2);
    // CI362 root fix: pin was stale (zero gold) vs the landed
    // one-gold-primary landing pinned by check5/check7/agentic3.
    // Intent is "no rival primary": exactly one btn-gold.
    expect(page.split("btn-gold").length - 1).toBe(1);
  });
});
