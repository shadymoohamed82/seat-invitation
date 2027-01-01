import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ar } from "@/lib/i18n/ar";
import { en } from "@/lib/i18n/en";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * REC-1 P1-A landing truth+fold (SCREENS.md S1, defect #1).
 * Title/meta/OG/share must say the same organizer-core
 * positioning as the H1 — not the invitation-niche tagline —
 * and the hero sub-line leads with emotion, not a feature list.
 * Fold ceilings: one gold CTA, two persona doors, two faces.
 */
describe("recovery1a landing truth: title/meta = H1 positioning", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const layout = read("src/app/layout.tsx");

  it("tagline (title + OG share title source) equals H1 promise EN+AR", () => {
    expect(en.tagline).toBe("One night, from the invitation to the door.");
    expect(ar.tagline).toBe("ليلة واحدة، من الدعوة لحد الباب.");
    // The H1 in page.tsx is the same sentence, so tab/share/H1 agree.
    // H1 renders bold+thin = the tagline sentence, no dead
    // duplicate promise copy kept for the pin.
    expect(page).toContain('promiseBold: "One night,"');
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain('promiseBold: "ليلة واحدة،"');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(page).not.toContain("promise:");
    // Root layout builds title + share from tagline: one source.
    expect(layout).toContain("`${dict.brand} — ${dict.tagline}`");
    expect(layout).toContain("publicShareMetadata(");
  });

  it("meta description: organizer core + emotion first, no feature list, purity", () => {
    expect(en.metaDescription.startsWith("For celebrations and the people who run them")).toBe(true);
    expect(ar.metaDescription.startsWith("للمناسبات واللي بيديروها")).toBe(true);
    expect(en.metaDescription).not.toMatch(/replies, hall, seats/);
    expect(ar.metaDescription).not.toMatch(/الردود والقاعة والمقاعد/);
    expect(ar.metaDescription).not.toMatch(/[A-Za-z]{4,}/);
    expect(en.metaDescription.length).toBeLessThan(220);
    expect(ar.metaDescription.length).toBeLessThan(220);
  });

  it("hero sub-line is emotion-first; feature list deleted EN+AR", () => {
    expect(page).toContain("Guests need no account and feel the night from the first tap.");
    expect(page).toContain("الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة.");
    expect(page).not.toContain("the guests, hall, seats and door behind it");
    expect(page).not.toContain("الضيوف والقاعة والمقاعد والباب");
    expect(page).not.toContain("A beautiful invitation your guests open from one link");
    expect(page).not.toContain("دعوة جميلة ضيوفك يفتحوها من لينك واحد");
  });

  it("fold ceilings: one gold CTA, two faces, three persona doors", () => {
    // Product41: third door is company/venue; fold ceilings hold.
    expect(count(page + artefact, "btn-primary")).toBe(1);
    expect(count(artefact, "data-landing-primary")).toBe(1);
    expect(count(page, 'data-entrance="')).toBe(3);
    expect(page).toContain("As a guest");
    expect(page).toContain("As organizer");
    // No invented proof, no price/lock/registration on the fold.
    expect(page).not.toMatch(/testimonial|trusted by|limited offer/i);
  });
});
