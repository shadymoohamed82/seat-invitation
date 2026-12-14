/**
 * Platform feel, part 2 (Step 8, integration round, F P2/P4/P6/P8/P9/P11).
 *
 * What this file pins (the rest is browser-verified: the headline on
 * the live dashboard, the map pulse, the two card treatments, the
 * settings theme picker + sticky nav + identity placement, the door
 * success moment, the meal ceremony, the camera hero, the status
 * screens — see the step's browser script):
 *
 *   - nightHeadline (F P2): the state-aware dashboard headline —
 *     "Everyone is inside" at 100%, "The hall is filling up" once
 *     arrivals pass 25% (the existing filling rule), "Guests are
 *     arriving" for the same state on a seatless event, "The night
 *     begins in N days" / tomorrow / tonight before doors while
 *     nobody has arrived; nothing when the night is already under
 *     way but below a quarter, and nothing after the date has passed.
 *     The honest zero-state rules stay: at 0 arrivals the dashboard
 *     never claims the hall is filling.
 *   - newlyBookedSeatIds (F P2): which seats became booked between
 *     two polls — the host map pulses exactly those, never the
 *     already-booked seats, never on the first load.
 *   - the new dictionary keys exist in both languages (F P2/P6/P8/
 *     P11) — language purity itself is scanned by
 *     tests/language-purity.test.ts.
 *   - P9(b) content check, pinned as data: every built-in venue
 *     ships with NO photo (photo: null) — any photo a built-in hall
 *     ever shows is one the organizer uploaded, i.e. a real photo
 *     of the place, so the banner treatment is safe for it.
 *   - source-order pins (the reorders): the check-in camera block
 *     sits above the event picker and the numbered how-to list is
 *     gone (one line under the camera); the meal picker uses the
 *     shared PlateIcon with a gold selected state; the door success
 *     result rides the live card with the welcome headline.
 *
 * Runs on the temp SQLite DB from tests/setup.ts (useTempDb), never
 * on live.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { nightHeadline } from "@/components/dashboard/StatsSection";
import { newlyBookedSeatIds } from "@/components/dashboard/HallMapSection";
import { getDict } from "@/lib/i18n";
import { DEFAULT_VENUES } from "@/features/seating";

const SRC = path.resolve("src");

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), "utf8");
}

describe("nightHeadline (F P2 — dashboard night headline)", () => {
  const base = {
    invited: 120,
    arrived: 0,
    declined: 0,
    eventDate: "2027-03-12T19:00:00",
    hasSeating: true,
    now: new Date("2027-03-05T12:00:00").getTime(),
  };

  it("before doors, nobody in yet: the night begins in N days", () => {
    expect(nightHeadline(base)).toEqual({ key: "nightBeginsIn", days: 7 });
  });

  it("one day out: tomorrow; same day: tonight", () => {
    expect(
      nightHeadline({
        ...base,
        now: new Date("2027-03-11T12:00:00").getTime(),
      }),
    ).toEqual({ key: "nightBeginsTomorrow" });
    expect(
      nightHeadline({
        ...base,
        now: new Date("2027-03-12T09:00:00").getTime(),
      }),
    ).toEqual({ key: "nightBeginsTonight" });
  });

  it("at 25% arrivals: the hall is filling up", () => {
    expect(nightHeadline({ ...base, arrived: 30 })).toEqual({
      key: "hallFillingUp",
    });
    // Just below a quarter: not filling yet.
    expect(
      nightHeadline({ ...base, arrived: 29, eventDate: "2027-03-12T19:00:00" }),
    ).toBeNull();
  });

  it("at 100% of the expected guests: everyone is inside", () => {
    expect(nightHeadline({ ...base, arrived: 120 })).toEqual({
      key: "nightHeadlineEveryone",
    });
    // Declined guests are not expected: 100 of 100 expected counts.
    expect(
      nightHeadline({ ...base, invited: 120, declined: 20, arrived: 100 }),
    ).toEqual({ key: "nightHeadlineEveryone" });
    // Everyone-inside wins over filling.
    expect(nightHeadline({ ...base, arrived: 119 })).toEqual({
      key: "hallFillingUp",
    });
  });

  it("seatless: the filling state never names a hall", () => {
    expect(
      nightHeadline({ ...base, hasSeating: false, arrived: 30 }),
    ).toEqual({ key: "nightHeadlineArriving" });
    expect(
      nightHeadline({ ...base, hasSeating: false, arrived: 120 }),
    ).toEqual({ key: "nightHeadlineEveryone" });
    expect(nightHeadline({ ...base, hasSeating: false })).toEqual({
      key: "nightBeginsIn",
      days: 7,
    });
  });

  it("after the date has passed with nobody inside: no headline (the attendance line says so)", () => {
    expect(
      nightHeadline({
        ...base,
        now: new Date("2027-03-13T12:00:00").getTime(),
      }),
    ).toBeNull();
  });

  it("an event with no guests expected never claims everyone is inside", () => {
    expect(
      nightHeadline({ ...base, invited: 0, declined: 0, arrived: 0 }),
    ).toEqual({ key: "nightBeginsIn", days: 7 });
  });
});

describe("newlyBookedSeatIds (F P2 — live map pulse)", () => {
  const free = (id: string) => ({ id, bookedByGuestId: null as string | null });
  const booked = (id: string, guest = "g1") => ({ id, bookedByGuestId: guest });

  it("first load: nothing pulses (no diff yet)", () => {
    expect(newlyBookedSeatIds(null, [booked("s1")])).toEqual([]);
  });

  it("no change: nothing pulses", () => {
    expect(
      newlyBookedSeatIds([free("s1"), booked("s2")], [free("s1"), booked("s2")]),
    ).toEqual([]);
  });

  it("one new booking pulses exactly that seat", () => {
    expect(
      newlyBookedSeatIds(
        [free("s1"), free("s2"), booked("s3")],
        [booked("s1"), free("s2"), booked("s3")],
      ),
    ).toEqual(["s1"]);
  });

  it("a party booking several seats pulses all of them", () => {
    expect(
      newlyBookedSeatIds(
        [free("s1"), free("s2")],
        [booked("s1", "g9"), booked("s2", "g9")],
      ),
    ).toEqual(["s1", "s2"]);
  });

  it("a freed seat never pulses (unbooking is not a new booking)", () => {
    expect(
      newlyBookedSeatIds([booked("s1")], [free("s1")]),
    ).toEqual([]);
  });
});

describe("Step 8 dictionary keys", () => {
  it("the headline set, the settings groups, the door welcome and the check-in line exist in both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      const dict = getDict(lang);
      expect(dict.nightHeadlineEveryone.length).toBeGreaterThan(0);
      expect(dict.nightHeadlineArriving.length).toBeGreaterThan(0);
      expect(dict.nightBeginsIn.length).toBeGreaterThan(0);
      expect(dict.nightBeginsTomorrow.length).toBeGreaterThan(0);
      expect(dict.nightBeginsTonight.length).toBeGreaterThan(0);
      // Details Wave 2 slice 6: four group headings replaced the
      // three Step 8 dividers (Event/Guests/Door/Access).
      expect(dict.settingsGroupEvent.length).toBeGreaterThan(0);
      expect(dict.settingsGroupGuests.length).toBeGreaterThan(0);
      expect(dict.settingsGroupDoor.length).toBeGreaterThan(0);
      expect(dict.settingsGroupAccess.length).toBeGreaterThan(0);
      expect(dict.doorWelcome.length).toBeGreaterThan(0);
      expect(dict.checkInHowTo.length).toBeGreaterThan(0);
      expect(dict.checkInHowToNameList.length).toBeGreaterThan(0);
    }
    // D7 (decided: option 1, the state-aware set) — the exact
    // wording, recorded here so a later edit cannot drift it.
    expect(getDict("en").nightHeadlineEveryone).toBe("Everyone is inside");
    expect(getDict("en").nightHeadlineArriving).toBe("Guests are arriving");
    expect(getDict("en").nightBeginsIn).toBe("The night begins in {days} days");
    expect(getDict("en").nightBeginsTomorrow).toBe("The night begins tomorrow");
    expect(getDict("en").nightBeginsTonight).toBe("The night begins tonight");
    expect(getDict("en").settingsGroupEvent).toBe("Event");
    expect(getDict("en").settingsGroupGuests).toBe("Guests");
    expect(getDict("en").settingsGroupDoor).toBe("Door");
    expect(getDict("en").settingsGroupAccess).toBe("Access");
    expect(getDict("en").doorWelcome).toBe("Welcome, {name}");
    expect(getDict("ar").nightHeadlineEveryone).toBe("الكل جوه");
    expect(getDict("ar").nightHeadlineArriving).toBe("الضيوف بيوصلوا");
    expect(getDict("ar").nightBeginsIn).toBe("الليلة بتبدأ بعد {days} يوم");
    expect(getDict("ar").nightBeginsTomorrow).toBe("الليلة بتبدأ بكرة");
    expect(getDict("ar").nightBeginsTonight).toBe("الليلة بتبدأ النهاردة");
    expect(getDict("ar").settingsGroupEvent).toBe("المناسبة");
    expect(getDict("ar").settingsGroupGuests).toBe("الضيوف");
    expect(getDict("ar").settingsGroupDoor).toBe("الباب");
    expect(getDict("ar").settingsGroupAccess).toBe("الوصول");
    expect(getDict("ar").doorWelcome).toBe("أهلاً، {name}");
  });
});

describe("P9(b) content check — built-in venue photos", () => {
  it("every built-in venue ships with NO photo", () => {
    expect(DEFAULT_VENUES.length).toBeGreaterThan(0);
    for (const venue of DEFAULT_VENUES) {
      expect(
        venue.photo,
        `${venue.id} must not carry a photo (a built-in hall has no real photo)`,
      ).toBeNull();
    }
  });
});

describe("source-order pins (F P8 / F P9a / F P11)", () => {
  it("check-in: the camera block sits above the event picker, and the numbered how-to is one line under the camera", () => {
    // W3-01: DoorView is the one door runtime; /checkin redirects.
    const src =
      readSrc("components/door/door-scan-sections.tsx") +
      readSrc("features/door/door-picker.tsx") +
      readSrc("components/door/door-shell.tsx");
    const camera = src.indexOf("dict.scanCamera");
    const cameraBlock = src.indexOf("const scanBlock");
    const picker = src.indexOf("checkinPickEvent");
    expect(cameraBlock).toBeGreaterThan(-1);
    expect(picker).toBeGreaterThan(-1);
    expect(
      cameraBlock,
      "camera must render above the event picker in source order",
    ).toBeLessThan(picker);
    expect(camera).toBeGreaterThan(-1);
    // The 1-2-3 numbered list is gone — one line under the camera.
    expect(src).not.toContain("<ol");
    expect(src).toContain("dict.checkInHowTo");
    expect(src).toContain("dict.checkInHowToNameList");
  });

  it("meal picker: the shared PlateIcon with a gold selected state and a check", () => {
    const src = readSrc("components/invite/ConfirmStep.tsx");
    expect(src).toContain("PlateIcon");
    expect(src).toContain("aria-pressed");
    // The selected meal carries the check (not just a border change).
    expect(src).toMatch(/meal === m[\s\S]{0,400}✓/);
  });

  it("door success: the live card, the welcome headline, gold — never generic green", () => {
    const src = readSrc("components/door/door-scan-sections.tsx");
    const resultAt = src.indexOf("Last-scan result");
    expect(resultAt).toBeGreaterThan(-1);
    const resultBlock = src.slice(resultAt, resultAt + 8000);
    expect(resultBlock).toContain("card-live");
    expect(resultBlock).toContain("dict.doorWelcome");
    expect(resultBlock).not.toContain("text-green-800");
  });

  it("settings: the invitation-look picker shows a miniature per look, and the identity section lives inside the form", () => {
    // Row 5 slice 5G: SettingsForm split by section — the pin
    // reads the form + its sections, assertions unchanged.
    const src =
      readSrc("components/SettingsForm.tsx") +
      readSrc("components/settings/SettingsHeaderSection.tsx") +
      readSrc("components/settings/SettingsDetailsSection.tsx") +
      readSrc("components/settings/SettingsDoorSection.tsx") +
      readSrc("components/settings/settingsGroups.ts");
    expect(src).toContain("IdentityOverridesSection");
    // R2-3 H1: one invitation miniature per named look — never
    // a hall map under another hall's name.
    expect(src).toContain("INVITATION_LOOKS");
    expect(src).toContain("data-invitation-look");
    expect(src).toContain("settings-theme");
    // Sticky section nav at the top of Settings.
    expect(src).toContain("sticky");
    expect(src).toContain("settingsGroupEvent");
    expect(src).toContain("settingsGroupGuests");
    expect(src).toContain("settingsGroupDoor");
    expect(src).toContain("settingsGroupAccess");
  });

  it("globals: exactly the two new container treatments", () => {
    const css = readSrc("app/globals.css");
    expect(css).toContain(".card-live");
    expect(css).toContain(".card-admin");
  });
});
