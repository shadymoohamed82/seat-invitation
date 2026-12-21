/**
 * Transform4 — settings dissolution into rooms.
 * Every settings field has exactly one home room; the settings
 * route only redirects (hash-aware); legacy anchors open their
 * room; a room save sends ONLY changed fields (a stale room
 * instance can never clobber another room's saved edit);
 * confirmation-only keeps no Night ghost — the upgrade controls
 * sit behind the one quiet line in Guests.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SETTINGS_ROOMS, roomForSettingsHash } from "@/components/settings/settingsGroups";
import { placeForHash } from "@/components/dashboard/dashboardPlaces";
import { buildSettingsPatch } from "@/components/settings/settings-patch";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("Transform4 settings dissolution", () => {
  it("every field anchor has exactly one room home", () => {
    const all = Object.values(SETTINGS_ROOMS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(SETTINGS_ROOMS.home).toEqual(
      expect.arrayContaining(["settings-name", "settings-date", "settings-delete"]),
    );
    expect(SETTINGS_ROOMS.invitation).toEqual(
      expect.arrayContaining(["settings-invite", "settings-theme", "settings-identity", "settings-wedding-film"]),
    );
    expect(SETTINGS_ROOMS.guests).toEqual(
      expect.arrayContaining(["settings-questions", "settings-deadline", "settings-pick", "settings-disposition"]),
    );
    expect(SETTINGS_ROOMS.night).toEqual(
      expect.arrayContaining([
        "settings-seating", "settings-venue", "settings-place", "settings-map",
        "settings-meals", "settings-door",
      ]),
    );
  });

  it("legacy settings hashes land in their room; pin/group hashes too", () => {
    expect(roomForSettingsHash("#settings-door")).toBe("night");
    expect(roomForSettingsHash("#settings-pin")).toBe("night");
    expect(roomForSettingsHash("#settings-group-door")).toBe("night");
    expect(roomForSettingsHash("#settings-group-guests")).toBe("guests");
    expect(roomForSettingsHash("#settings-theme")).toBe("invitation");
    expect(roomForSettingsHash("#settings-name")).toBe("home");
    expect(roomForSettingsHash("")).toBe("home");
    expect(placeForHash("#settings-door")).toBe("night");
    expect(placeForHash("#settings-invite")).toBe("invitation");
    expect(placeForHash("#settings-questions")).toBe("guests");
    expect(placeForHash("#settings-delete")).toBe("home");
  });

  it("settings route redirects, renders no form; rooms host the form", () => {
    const page = read("src/app/events/[id]/settings/page.tsx");
    expect(page).not.toContain("<SettingsForm");
    expect(page).toContain("SettingsLegacyRedirect");
    const dash = read("src/components/Dashboard.tsx");
    for (const room of ["home", "guests", "invitation", "night"]) {
      expect(dash).toContain(`room="${room}"`);
    }
    // Lazy: editor chain never in dashboard first paint.
    const host = read("src/components/dashboard/RoomSettings.tsx");
    expect(host).toContain('dynamic(() => import("@/components/SettingsForm")');
    // No second settings address left in the rooms' own links.
    expect(dash).not.toContain("/settings#");
    expect(read("src/components/dashboard/InvitationRoom.tsx")).not.toContain("/settings");
    expect(read("src/components/dashboard/DoorSetupChecklist.tsx")).not.toContain("/settings");
  });

  it("room save sends only changed fields — no cross-room clobber", () => {
    const base = {
      name: "Layla & Omar", dateMoved: false, date: "2027-01-01T19:00",
      meals: [{ en: "Chicken", ar: "" }], inviteText: "hi",
      questions: ["Song?"], themeOverride: null, aiApproved: false,
      confirmMealRemoval: false, deadline: "", originalDeadline: "",
      doorMode: "qr" as const, originalDoorMode: "qr" as const,
      pickMode: "instant" as const, originalPickMode: "instant" as const,
      approvalExpectation: "", originalExpectation: "",
      autoApproveClean: false, originalAutoClean: false,
      original: {
        name: "Layla & Omar", meals: [{ en: "Chicken", ar: "" }],
        inviteText: "hi", questions: ["Song?"], themeKey: "venue",
      },
      themeKey: "venue",
    };
    expect(buildSettingsPatch(base)).toEqual({});
    const renamed = buildSettingsPatch({ ...base, name: "Omar & Layla" });
    expect(renamed).toEqual({ name: "Omar & Layla" });
    const deadlineOnly = buildSettingsPatch({
      ...base, deadline: "2026-12-01T12:00",
    });
    expect(Object.keys(deadlineOnly)).toEqual(["numbersDeadline"]);
  });

  it("confirmation-only: no Night form ghost, quiet expandable upgrade in Guests", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("OptionalNightSettings");
    const host = read("src/components/dashboard/RoomSettings.tsx");
    expect(host).toContain("data-optional-door");
    expect(host).toContain("data-optional-night");
    expect(host).toContain("nightVisible(caps)");
  });
});
