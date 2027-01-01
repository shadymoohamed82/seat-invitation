import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Mkt-B — landing/demo conversion honesty. In a first-time
 * visitor's shoes the proof CTA said "Try it as a guest" (and the
 * copy around it promised the guest invitation "exactly as your
 * guests would see it"), but both copies of it landed on the
 * organizer dashboard — the promised experience was one more hunt
 * away, behind the DemoBanner's step 1. Each label now lands
 * where it says: guest CTAs open the demo's general guest
 * invitation (seeded general + open, restored on the daily
 * reset — the same route DemoBanner step 1 uses), and the
 * organizer's side of the sample stays reachable under its own
 * label. The nav gold remains the landing's one primary CTA.
 */
describe("landing demo CTAs land where their labels say", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact; // Design40: hero CTA/artefact switch live in the component

  it("the guest-labelled CTA opens the guest invitation, not the dashboard", () => {
    // Check5-B: the duplicated sample merged into one proof, so
    // the guest CTA appears once (was twice, hero + artefact).
    // Design40: guest-labelled sample link + guest artefact face
    // both open the sample wedding as a guest; demo general-link
    // door link deleted (one way per job).
    expect(count(page, "href={`/invite/general/${demo.id}`}")).toBe(0);
    expect(count(landing, "data-demo-guest-cta")).toBe(1);
    // Final-A: exactly one sample href in the hero — the artefact.
    expect(count(page, 'href={sampleHrefFor("wedding", lang)}')).toBe(1); // Coherence36 localized
    expect(page).toContain("sampleHref={sampleHrefFor(\"wedding\", lang)}"); // visible quiet link
    expect(page).toContain("See a sample night");
    expect(page).toContain("شوف ليلة تجريبية");
  });

  it("the organizer view of the sample stays one honest tap away", () => {
    expect(count(page, "`/events/${demo.id}`")).toBe(1); // organizer face target
    expect(count(landing, "data-organizer-proof")).toBe(1);
    expect(page).toContain("As organizer"); // switch label announces the face
    expect(page).toContain("كمنظّم");
  });

  it("still exactly one gold primary on the landing (the nav)", () => {
    expect(count(landing, "btn-primary")).toBe(1); // Design40 gold in artefact hero
    expect(count(landing, "landing-secondary-cta")).toBe(0); // quiet text sample link
  });

  it("new label is pure EN / pure AR with no invented claim", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.demoTryOrganizer).toBe("See the event dashboard");
    expect(en.demoTryOrganizer).not.toMatch(/[\u0600-\u06FF]/);
    expect(ar.demoTryOrganizer).toBe("شوف لوحة الفعالية");
    expect(ar.demoTryOrganizer).not.toMatch(/[A-Za-z]/);
    for (const copy of [en.demoTryOrganizer, ar.demoTryOrganizer]) {
      expect(copy).not.toMatch(/\$|%|price|free|testimonial/i);
    }
  });
});
