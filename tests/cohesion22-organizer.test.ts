import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sectionsForPlace } from "@/components/dashboard/dashboardPlaces";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const caps = (over: Record<string, boolean> = {}) => ({
  hasHall: false, hasSeating: false, hasDoor: false, hasMeals: false, ...over,
});

describe("cohesion22 organizer heart", () => {
  it("capability choices and after-night report live in their owner's room", () => {
    // Confirmation-only: no Night ghost, optional choices are a quiet
    // Home row (spec §5a), report is Home after the night.
    expect(sectionsForPlace("home", caps())).toContain("OptionalNightSettings");
    expect(sectionsForPlace("home", caps())).toContain("NightReport");
    expect(sectionsForPlace("guests", caps())).not.toContain("NightReport");
    // Door on: report moves into Night, optional row disappears.
    const door = caps({ hasDoor: true });
    expect(sectionsForPlace("night", door)).toContain("NightReport");
    expect(sectionsForPlace("home", door)).not.toContain("OptionalNightSettings");
    expect(sectionsForPlace("home", door)).not.toContain("NightReport");
    const dash = read("src/components/Dashboard.tsx");
    // Optional row renders in Home, not above the guest list.
    expect(dash.indexOf("<OptionalNightSettings")).toBeLessThan(
      dash.indexOf('placeProps("guests")'),
    );
  });

  it("nearest occasion is said once on account home", () => {
    expect(read("src/app/home/page.tsx")).toContain("isNext={");
    const card = read("src/app/home/EventCard.tsx");
    expect(card).toContain("!isNext && event.counts !== null");
    expect(card).toContain("formatPartyPeople");
    const hero = read("src/app/home/TodayHero.tsx");
    // One filled step: New occasion is a quiet link, not a second pill.
    expect(hero).not.toContain("btn-secondary");
  });

  it("guests summary: people pluralised, invitations separate", () => {
    const s = read("src/components/guests/GuestsSummary.tsx");
    expect(s).toContain("formatPartyPeople");
    expect(s).not.toContain("شخص أكّدوا");
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).not.toContain("{dict.importGuests}");
  });

  it("door: scan is the one filled step, typed code is a visible secondary", () => {
    const scan = read("src/components/door/door-scan-sections.tsx");
    expect(scan).toContain("data-door-type-code");
    // Design40 supersedes the quiet <details>: a visible 56px
    // secondary button, its submit the one primary only when open.
    expect(scan).not.toContain("<details");
    expect(scan).toContain("aria-expanded={typeCodeOpen}");
    const rush = read("src/components/door/DoorRush.tsx");
    // Offline wording only when actually offline; queued-only is honest.
    expect(rush).toContain("{(!online || queued > 0) && ("); // Product41: offline/queued honesty band
    expect(rush).toContain("formatPartyPeople");
  });

  it("invitation room: no storefront, edit is not a second primary", () => {
    const dash = read("src/components/Dashboard.tsx");
    // Design40 S3: templates unmounted from the live occasion;
    // the editor sits in the room's one More disclosure.
    expect(dash).not.toContain("TemplatesSection");
    expect(dash).toContain("data-invitation-more");
    expect(read("src/components/dashboard/InvitationRoom.tsx")).not.toContain("btn-primary");
    expect(read("src/components/dashboard/LinksPanel.tsx")).not.toContain("(${guests.length})");
  });

  it("paste first: file upload is a quiet door, review is the step", () => {
    const imp = read("src/components/guests/GuestImportSection.tsx");
    expect(imp.indexOf("<textarea")).toBeLessThan(imp.indexOf("dict.uploadExcel"));
    expect(imp).toContain("data-guest-upload-quiet");
  });

  it("door/VIP party sizes carry their people unit, never bare", () => {
    for (const f of ["src/components/door/door-guest-sections.tsx","src/components/door/door-shell.tsx","src/components/dashboard/VipAssign.tsx"]) {
      const s = read(f);
      expect(s, f).toContain("formatPartyPeople");
      expect(s, f).not.toContain("· {g.partySize}");
      expect(s, f).not.toContain("({g.partySize})");
    }
  });

  it("room strength lines live in the dictionary; no duplicate room-door cards (Rebuild38)", () => {
    expect(en.roomNightLine).toContain("Door check-in and your door team");
    expect(ar.roomNightLine).toContain("استقبال الضيوف عند الباب وفريقكم");
    expect(read("src/components/Dashboard.tsx")).not.toContain("RoomDoors");
  });

  it("guest save says it saved, with units, and that nobody was messaged", () => {
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).toContain("data-guests-saved");
    expect(gm).toContain("dict.guestsSavedLine");
    expect(en.guestsSavedLine).toContain("Nobody has been messaged");
    expect(ar.guestsSavedLine).toContain("لم يتم إرسال أي رسالة");
  });

  it("guest ticket: one hall door, calendar is quiet", () => {
    const entry = read("src/components/invite/EntryCard.tsx");
    expect(entry).toContain("onSeeHallAgain && !onFindMyTable");
    expect(entry).not.toContain('className="btn-secondary block w-full');
  });
});
