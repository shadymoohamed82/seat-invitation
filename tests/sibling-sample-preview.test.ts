import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OCCASION_WORLDS, worldDateLabel } from "@/lib/shared/occasion-worlds";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

// Sibling fixes (2026-12-23): the sample preview is a sibling of the
// real guest RSVP (no preselected answer), the founding-organizer
// AR line speaks warm Egyptian like the rest of the public pricing
// surface, and the sample date must hydrate identically — server
// Node ICU renders en-GB "Saturday, 12 June 2027" while browsers
// render "Saturday 12 June 2027", so Intl literal punctuation can
// never be part of the rendered string.
const read = (p: string) => readFileSync(p, "utf8");

describe("sample preview RSVP preselect (sibling of GeneralLinkForm)", () => {
  const preview = read("src/components/templates/SamplePreview.tsx");

  it("attending starts unchosen, restart unchooses, Next waits", () => {
    expect(preview).toContain("useState<boolean | null>(null)");
    expect(preview).not.toContain("useState(true)");
    expect(preview).toContain("setAttending(null)");
    expect(preview).toContain('step === "rsvp" ? attending !== null');
    expect(preview).toContain("dict.chooseReplyFirst");
  });

  it("party size only for a guest who chose coming", () => {
    expect(preview).toContain("{attending === true && entry.householdParty && (");
    expect(preview).not.toContain("{attending && entry.householdParty");
  });

  it("seat-path samples (no RSVP step) never read as declined", () => {
    // Hall samples go invitation -> seat -> meal -> entry-card with
    // attending still null; only an explicit "can't come" declines.
    expect(preview).toContain("attending === false");
    expect(preview).not.toContain("{attending ? dict.samplePreviewConfirmationWhat");
    expect(preview).not.toContain("{attending ? (");
  });
});

describe("founding organizer AR register", () => {
  it("warm Egyptian: جنيه / كل شهر, no formal جنيهًا / شهريًا", () => {
    expect(ar.priceFoundingOrganizer).not.toContain("جنيهًا");
    expect(ar.priceFoundingOrganizer).not.toContain("شهريًا");
    expect(ar.priceFoundingOrganizer).toContain("2,999 جنيه لكل مناسبة");
    expect(ar.priceFoundingOrganizer).toContain("2,499 جنيه كل شهر");
    expect(ar.priceFoundingOrganizer).toContain("4,999 جنيه");
    // Amounts unchanged (commercial-pricing-demo pins them too).
    expect(en.priceFoundingOrganizer).toContain("EGP 2,999");
  });
});

describe("sample date hydration (EN Saturday comma)", () => {
  it("worldDateLabel builds its own punctuation from parts, never Intl literals", () => {
    const src = read("src/lib/shared/occasion-worlds.ts");
    expect(src).toContain("formatToParts");
    expect(src).not.toMatch(/DateTimeFormat\([\s\S]*?\)\.format\(/);
  });

  it("annual-dinner sample reads the same in EN and AR", () => {
    const dinner = OCCASION_WORLDS["annual-dinner"];
    const now = Date.parse("2026-12-23T12:00:00+02:00");
    // 12 June 2027 is a Saturday in Cairo.
    expect(worldDateLabel(dinner, en, "en", now)).toBe(
      `Saturday, 12 June 2027 · ${en.worldDinnerDate}`,
    );
    expect(worldDateLabel(dinner, ar, "ar", now)).toBe(
      `السبت، ١٢ يونيو ٢٠٢٧ · ${ar.worldDinnerDate}`,
    );
  });
});
