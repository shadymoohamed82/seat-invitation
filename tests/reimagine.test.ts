import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EARNING_DOORS,
  GALLERY_FAMILIES,
  MASTERPIECE_KEYS,
  ORGANIZING_KEYS,
  PLAN_STATE,
  QUIET_TRADITION_KEYS,
} from "@/lib/shared/reimagine";
import { QUIET_OCCASION_KEYS } from "@/lib/shared/focus-order";
import { mascotSurface } from "@/lib/mascot-companion";

const read = (p: string) => readFileSync(p, "utf8");

describe("reimagined reference contract (2026-12-17 evening)", () => {
  it("few masterpieces only: wedding/engagement/birthday/graduation, no baby", () => {
    expect(MASTERPIECE_KEYS).toEqual([
      "wedding",
      "engagement",
      "birthday",
      "graduation",
    ]);
    const sold = GALLERY_FAMILIES.flatMap((f) => [...f.keys]);
    expect(sold).not.toContain("baby-shower");
    expect(QUIET_OCCASION_KEYS).not.toContain("baby-shower");
    // No key sold twice; organizing never mixes into masterpieces.
    expect(new Set(sold).size).toBe(sold.length);
    for (const k of ORGANIZING_KEYS) expect(MASTERPIECE_KEYS).not.toContain(k);
    expect(QUIET_TRADITION_KEYS).toEqual(["katb-kitab", "henna"]);
    expect(GALLERY_FAMILIES.map((f) => f.id)).toEqual([
      "masterpieces",
      "organizing",
      "quiet",
    ]);
  });

  it("landing carries both earning doors, one gold CTA in hero only", () => {
    expect(EARNING_DOORS).toEqual([
      { id: "invitations", href: "/templates" },
      { id: "organizing", href: "/home" },
    ]);
    const page = read("src/app/page.tsx");
    expect(page).toContain('data-entrance="invitations"');
    expect(page).toContain('data-entrance="organizing"');
    // QR stays organizer-to-ushers internal, never the headline:
    // confirmation-only is a complete way, said positively in
    // both languages without naming internal entry machinery
    // on the public face (guest copy never exposes internals).
    expect(page).toContain("Confirmation only is complete.");
    expect(page).toContain("والتأكيد بس كفاية وكامل.");
    expect(page).not.toContain("no entry code");
    // Christmas band is the seasonal edition component (gated).
    expect(page).not.toContain("<ChristmasEdition"); // S2 off landing
    expect(read("src/components/design/ChristmasEdition.tsx")).toContain(
      "winterEditionInSeason()",
    );
  });

  it("gallery customize promise is true and named-person honoured", () => {
    const page = read("src/app/templates/page.tsx");
    // Crowding diet 2026-12-19: the customize promise lives once,
    // in the masthead subline (galleryWhat: make it yours, change
    // anything); the second heading+lede repeating it is gone.
    // Named-person choice is honoured in the studio link mode.
    expect(page).toContain("dict.galleryWhat");
    expect(page).not.toContain("Invitation masterpieces");
    expect(page).toContain("catalogueForPersona(persona)"); // Product41 one catalogue, persona-filtered // S3, families gone
  });

  it("plan state honest: no payment today, lock off, no invented price", () => {
    expect(PLAN_STATE).toEqual({ paymentTakenToday: false, accessLockOn: false });
    const home = read("src/app/home/HomeProfile.tsx");
    expect(home).toContain("data-plan-state");
    expect(home).toContain("nothing locks your occasions");
    expect(home).not.toMatch(/\$\s?\d|USD|checkout/i);
  });

  it("teddy companion: platform/organizer only, never guest/door", () => {
    expect(mascotSurface("/home")).toBe("companion");
    expect(mascotSurface("/templates")).toBe("companion");
    expect(mascotSurface("/invite/general/x")).toBe("hidden");
    expect(mascotSurface("/door")).toBe("hidden");
    expect(mascotSurface("/checkin")).toBe("hidden");
  });

  it("no image generation returns with this package", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).not.toContain("GenerateArtwork");
  });
});
