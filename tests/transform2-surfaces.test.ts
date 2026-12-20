import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Transform2 (2026-12-20, base 3eecc5d): safe P0 surface wins.
 * Measured before: guests journey card 2 choices + ~35 words
 * naming a section that no longer exists ("Share & print" —
 * the room is Invitation since P3) with hard-coded bilingual
 * copy; seat legend explained 3 of 4 seat states (HELD colour
 * unexplained — colour-only state); door showed no offline
 * indicator while the outbox was empty; dashboard masthead
 * eyebrow repeated the room name + an unexplained "Live".
 * Waheed: one next step, choice diet, state never colour-only.
 * Inspiration (study, never copy): Dribbble calm hero / one
 * CTA and the glass-sidebar reel's calm layered nav — applied
 * here as subtraction only; no glass-over-photo (contrast),
 * no invented proof.
 */
const read = (p: string) => readFileSync(p, "utf8");

describe("transform2 surfaces", () => {
  it("guests: journey card names the Invitation room, one link, dict copy", () => {
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).not.toContain("Share & print");
    expect(gm).not.toContain("المشاركة والطباعة");
    const card = gm.slice(gm.indexOf("data-guests-journey"));
    const block = card.slice(0, card.indexOf("</div>"));
    expect(block).toContain("#place-invitation");
    expect(block).toContain("dict.guestsJourney");
    // HostHeader parent already links back — no duplicate choice.
    expect(block).not.toContain("backToDashboard");
    expect(read("src/lib/i18n/en.ts")).toContain("guestsJourneyEmpty:");
    expect(read("src/lib/i18n/ar.ts")).toContain("guestsJourneyEmpty:");
  });

  it("seatmap: legend labels every seat state, held included", () => {
    const chrome = read("src/components/seat-map/SeatMapChrome.tsx");
    const legend = chrome.slice(chrome.indexOf("SeatMapLegend"));
    expect(legend).toContain("dict.free");
    expect(legend).toContain("dict.booked");
    expect(legend).toContain("dict.seatStateHeld");
    expect(legend).toContain("dict.vipReserved");
  });

  it("door: offline indicator shows even with an empty outbox", () => {
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).toContain("data-door-offline");
    expect(shell).toContain("dict.rushOffline");
  });

  it("dashboard masthead: no repeated room eyebrow / unexplained Live", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).not.toContain("dict.menuHome} · {dict.live}");
  });

  it("docs truth: package description names the platform, not a gig", () => {
    const pkg = read("package.json");
    expect(pkg).not.toContain("Fiverr gig");
    expect(pkg).toContain("Event Management");
  });
});
