/**
 * Slice F — little teddy mascot pins (nameless, Shady 2026-12-15).
 * Source-scan precedent (no DOM test setup in this repo): the five
 * states exist, placements are exactly the three approved brand
 * moments, he never lands on the wedding invitation face or door
 * ops, copy exists EN+AR with language purity, decorative by
 * default, motion stills under reduced-motion.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("mascot character system", () => {
  const src = read("src/components/mascot/SeatMascot.tsx");

  it("ships all five states", () => {
    for (const state of ["welcome", "seal", "door", "empty", "success"]) {
      expect(src).toContain(`"${state}"`);
    }
  });

  it("is decorative by default, labelled only on request", () => {
    expect(src).toContain("aria-hidden={label ? undefined : true}");
    expect(src).toContain('role={label ? "img" : undefined}');
  });

  it("uses token colours, no stock or traced art", () => {
    expect(src).toContain("var(--mascot-fur");
    expect(src).not.toMatch(/https?:\/\//);
    expect(src).not.toContain("<image");
  });

  it("motion stills under prefers-reduced-motion", () => {
    const css = read("src/app/identity.css") + read("src/app/tokens.css"); // S9
    const block = css.slice(css.indexOf("Mascot tokens"));
    expect(block).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(block).toContain("--mascot-vest: var(--evergreen-9)");
  });

  it("copy exists in both languages with purity", () => {
    for (const key of [
      "mascotWelcome",
      "mascotEmpty",
      "mascotLabel",
    ] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(ar[key].length).toBeGreaterThan(0);
      // Arabic copy carries no Latin words.
      expect(ar[key]).not.toMatch(/[A-Za-z]/);
    }
    // The bear has no name: no name key, and no proposed name in copy.
    expect(en).not.toHaveProperty("mascotName");
    expect(ar).not.toHaveProperty("mascotName");
    for (const v of [en.mascotWelcome, en.mascotEmpty, en.mascotLabel]) {
      expect(v).not.toContain("Qaws");
    }
  });

  it("placements are the approved moments only; landing figure deleted (Design40)", () => {
    // In-flow landing mascot deleted — global assistant only,
    // never two teddies beside the wedding seal.
    expect(read("src/app/page.tsx")).not.toContain("SeatMascot");
    expect(read("src/app/page.tsx")).not.toContain('state="welcome"');
    // S10: the empty moment lives in the shared teaching empty
    // state; the guest list mounts it for zero guests.
    expect(read("src/components/help/TeachingEmptyState.tsx")).toContain(
      'state="empty"',
    );
    expect(read("src/components/guests/GuestListSection.tsx")).toContain(
      "<TeachingEmptyState",
    );
    expect(read("src/components/invite/EntryCard.tsx")).toContain(
      'state="success"',
    );
  });

  it("never on the wedding face or door operations", () => {
    for (const file of [
      "src/components/invite/WeddingCeremony.tsx",
      "src/components/invite/OccasionCeremony.tsx",
      "src/components/DoorView.tsx",
      "src/components/CheckInPage.tsx",
    ]) {
      if (fs.existsSync(path.join(__dirname, "..", file))) {
        expect(read(file)).not.toContain("SeatMascot");
      }
    }
  });
});
