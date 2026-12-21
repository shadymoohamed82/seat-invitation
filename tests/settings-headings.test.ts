/**
 * Details Wave 2 slice 6 — settings headings/division.
 *
 * The settings page groups under three headings in host-journey
 * order — Event المناسبة · Guests الضيوف · Door الباب —
 * with delete alone (burgundy) at the bottom. Transform3 killed
 * Access: door PIN + credential live in the Night room.
 * Headings/division ONLY: every field keeps its anchor id exactly
 * once, every save path is the one it was before (the form's one
 * save, the disposition form's own save, the two-tap delete), and
 * the Guests/Door words are the host menu's words.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import {
  SETTINGS_DELETE_ANCHOR,
  SETTINGS_ROOMS,
} from "@/components/settings/settingsGroups";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

const FORM = "src/components/SettingsForm.tsx";
const SECTIONS = [
  "src/components/settings/SettingsDetailsSection.tsx",
  "src/components/settings/SettingsHallSection.tsx",
  "src/components/settings/SettingsGuestsSection.tsx",
  "src/components/settings/SettingsDoorSection.tsx",
];

describe("settings rooms — the division (Transform4)", () => {
  it("four rooms; every field anchor in exactly one; delete in Home", () => {
    expect(Object.keys(SETTINGS_ROOMS)).toEqual([
      "home", "guests", "invitation", "night",
    ]);
    const all = Object.values(SETTINGS_ROOMS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(
      [
        "settings-name", "settings-date", "settings-delete",
        "settings-questions", "settings-deadline", "settings-pick",
        "settings-disposition", "settings-invite",
        "settings-wedding-film", "settings-theme", "settings-identity",
        "settings-seating", "settings-venue", "settings-place",
        "settings-map", "settings-meals", "settings-door",
      ].sort(),
    );
    expect(SETTINGS_DELETE_ANCHOR).toBe("settings-delete");
    expect(SETTINGS_ROOMS.home).toContain(SETTINGS_DELETE_ANCHOR);
  });

  it("the division is the host's mental model, room by room", () => {
    expect([...SETTINGS_ROOMS.home]).toEqual([
      "settings-name", "settings-date", "settings-delete",
    ]);
    expect([...SETTINGS_ROOMS.guests]).toEqual([
      "settings-questions", "settings-deadline",
      "settings-pick", "settings-disposition",
    ]);
    expect([...SETTINGS_ROOMS.invitation]).toEqual([
      "settings-invite", "settings-wedding-film",
      "settings-theme", "settings-identity",
    ]);
    expect([...SETTINGS_ROOMS.night]).toEqual([
      "settings-seating", "settings-venue", "settings-place",
      "settings-map", "settings-meals", "settings-door",
    ]);
  });

  it("each anchor id renders exactly once across form + sections", () => {
    const src = [FORM, ...SECTIONS,
      "src/components/settings/WeddingFilmSection.tsx"].map(read).join("\n");
    for (const id of Object.values(SETTINGS_ROOMS).flat()) {
      const occurrences = src.split(`id="${id}"`).length - 1;
      expect(occurrences, id).toBe(1);
    }
  });

  it("the form renders one room at a time, delete in Home last", () => {
    const src = read(FORM);
    for (const room of ["home", "invitation", "guests"]) {
      expect(src).toContain(`room === "${room}"`);
    }
    expect(src).toContain('data-settings-room="night"');
    expect(src.indexOf('id="settings-delete"'))
      .toBeGreaterThan(src.indexOf("<SettingsNameDateSection"));
    expect(src).not.toContain("SettingsGroup");
  });

  it("no sticky group nav — the rooms are the wayfinding", () => {
    const head = read("src/components/settings/SettingsHeaderSection.tsx");
    expect(head).not.toContain("SETTINGS_GROUPS");
    expect(head).not.toContain("useScrollSpy");
  });
});

describe("settings groups — words", () => {
  it("EN and AR headings are exact, and Guests/Door match the host menu", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.settingsGroupEvent).toBe("Event");
    expect(en.settingsGroupGuests).toBe("Guests");
    expect(en.settingsGroupDoor).toBe("Door");
    expect(ar.settingsGroupEvent).toBe("المناسبة");
    expect(ar.settingsGroupGuests).toBe("الضيوف");
    expect(ar.settingsGroupDoor).toBe("الباب");
    // One vocabulary everywhere: the settings Guests topic uses the
    // guests-page word; the menu item is "Guests & replies" because
    // it jumps to that dashboard group (naming slice C). Door matches.
    expect(en.settingsGroupGuests).toBe(en.guests);
    expect(en.settingsGroupDoor).toBe(en.menuDoor);
    expect(ar.settingsGroupGuests).toBe(ar.guests);
    expect(ar.settingsGroupDoor).toBe(ar.menuDoor);
  });

  it("the old evening/after-the-night dividers are gone, not left dead", () => {
    const en = getDict("en") as Record<string, unknown>;
    const ar = getDict("ar") as Record<string, unknown>;
    expect(en.settingsGroupEvening).toBeUndefined();
    expect(en.settingsGroupAfter).toBeUndefined();
    expect(ar.settingsGroupEvening).toBeUndefined();
    expect(ar.settingsGroupAfter).toBeUndefined();
  });
});

describe("settings groups — save paths unchanged", () => {
  it("the one form save lives in the sticky save bar (R2-3)", () => {
    const bar = read("src/components/settings/SettingsSaveBar.tsx");
    expect(bar).toContain("onClick={save}");
    expect(bar).toContain("disabled={saving||!canSave}");
    expect(bar).toContain("dict.saveSettings");
    expect(bar).toContain("dict.pendingSavingSettings");
    // Transform3: no ghost access card; old #settings-pin links
    // redirect to Night, PIN control lives there only.
    const form = read(FORM);
    expect(form).not.toContain("SettingsAccessSection");
    expect(form).not.toContain("doorPin");
    const redirect = read("src/components/settings/SettingsLegacyRedirect.tsx");
    expect(redirect).toContain("roomForSettingsHash");
    expect(read("src/components/settings/settingsGroups.ts"))
      .toContain("settings-pin");
    const night = read("src/components/dashboard/DoorCredentialPanel.tsx");
    expect(night).toContain("slice(0, 8)");
  });

  it("the disposition form and the two-tap delete keep their own paths", () => {
    const src = read(FORM);
    expect(src).toContain("<DeadlineDispositionForm");
    expect(src).toContain("onClick={deleteThisEvent}");
    expect(src).toContain("dict.deleteEventConfirm");
    // Delete stands alone in burgundy, below every group.
    const deleteBlock = src.slice(src.indexOf('id="settings-delete"'));
    expect(deleteBlock).toContain("chrome-danger");
    expect(deleteBlock).not.toContain("SettingsGroup");
  });

  it("no section gained or lost a save of its own", () => {
    // Guests (dial) and Door (mode) are fields of the one form
    // save — neither renders a save button of its own.
    for (const file of [
      "src/components/settings/SettingsGuestsSection.tsx",
      "src/components/settings/SettingsDoorSection.tsx",
    ]) {
      const src = read(file);
      expect(src, file).not.toContain("dict.saveSettings");
      expect(src, file).not.toContain("hostFetch");
    }
    // The actions module — every endpoint — is untouched by design:
    // it still owns save/delete/venue/seating/map/photo.
    const actions = read("src/components/settings/settings-actions.ts");
    for (const fn of [
      "deleteThisEvent",
      "save",
      "changeVenue",
      "toggleSeating",
      "saveMap",
      "onPhoto",
      "removePhoto",
    ]) {
      expect(actions).toContain(fn);
    }
  });
});
