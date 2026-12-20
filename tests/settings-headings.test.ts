/**
 * Details Wave 2 slice 6 — settings headings/division.
 *
 * The settings page groups under four headings in host-journey
 * order — Event المناسبة · Guests الضيوف · Door الباب ·
 * Access الوصول — with delete alone (burgundy) at the bottom.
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
  SETTINGS_GROUPS,
} from "@/components/settings/settingsGroups";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

const FORM = "src/components/SettingsForm.tsx";
const SECTIONS = [
  "src/components/settings/SettingsDetailsSection.tsx",
  "src/components/settings/SettingsHallSection.tsx",
  "src/components/settings/SettingsGuestsSection.tsx",
  "src/components/settings/SettingsDoorSection.tsx",
  "src/components/settings/SettingsAccessSection.tsx",
];

describe("settings groups — the division", () => {
  it("four groups in order: Event, Guests, Door, Access", () => {
    expect(SETTINGS_GROUPS.map((g) => g.id)).toEqual([
      "event",
      "guests",
      "door",
      "access",
    ]);
    expect(SETTINGS_GROUPS.map((g) => g.anchor)).toEqual([
      "settings-group-event",
      "settings-group-guests",
      "settings-group-door",
      "settings-group-access",
    ]);
  });

  it("every field anchor belongs to exactly one group; delete is alone", () => {
    const grouped = SETTINGS_GROUPS.flatMap((g) => [...g.fields]);
    // The 16 field anchors the sticky nav has always listed, each
    // exactly once — nothing dropped, nothing duplicated by the
    // regrouping.
    expect([...grouped].sort()).toEqual(
      [
        "settings-name",
        "settings-date",
        "settings-meals",
        "settings-invite",
        "settings-questions",
        "settings-theme",
        "settings-identity",
        "settings-seating",
        "settings-venue",
        "settings-place",
        "settings-map",
        "settings-deadline",
        "settings-pick",
        "settings-disposition",
        "settings-door",
        "settings-pin",
      ].sort(),
    );
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(SETTINGS_DELETE_ANCHOR).toBe("settings-delete");
    expect(grouped).not.toContain(SETTINGS_DELETE_ANCHOR);
  });

  it("the grouping is the host's mental model, field by field", () => {
    const byId = Object.fromEntries(
      SETTINGS_GROUPS.map((g) => [g.id, [...g.fields]]),
    );
    // Event: operational facts first, design inside the editor
    // last (S-B one editor; anchors unchanged).
    expect(byId.event).toEqual([
      "settings-name",
      "settings-date",
      "settings-seating",
      "settings-venue",
      "settings-invite",
      "settings-meals",
      "settings-questions",
      "settings-place",
      "settings-map",
      "settings-theme",
      "settings-identity",
    ]);
    // Guests: the rules that govern guests and their replies.
    expect(byId.guests).toEqual([
      "settings-deadline",
      "settings-pick",
      "settings-disposition",
    ]);
    // Door: how guests get in. Access: who may open the door page.
    expect(byId.door).toEqual(["settings-door"]);
    expect(byId.access).toEqual(["settings-pin"]);
  });

  it("each anchor id renders exactly once across form + sections", () => {
    const src = [FORM, ...SECTIONS].map(read).join("\n");
    for (const id of [
      ...SETTINGS_GROUPS.flatMap((g) => [...g.fields]),
      SETTINGS_DELETE_ANCHOR,
    ]) {
      const occurrences = src.split(`id="${id}"`).length - 1;
      expect(occurrences, id).toBe(1);
    }
  });

  it("the form composes the groups in order, delete after Access", () => {
    const src = read(FORM);
    const at = (needle: string) => {
      const i = src.indexOf(needle);
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      at('groupId="event"'),
      at("<SettingsNameDateSection"),
      at("<SettingsHallSection"),
      at("<SettingsMealsQuestionsSection"),
      // S-B: look + identity compose inside the editor slot.
      at("designExtras={"),
      at("<SettingsInvitationLookSection"),
      at('id="settings-identity"'),
      at('groupId="guests"'),
      at('id="settings-deadline"'),
      at("<SettingsGuestsSection"),
      at('id="settings-disposition"'),
      at('groupId="door"'),
      at("<SettingsDoorSection"),
      at('groupId="access"'),
      at("<SettingsAccessSection"),
      at('id="settings-delete"'),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("the sticky nav is the four groups only (R2-3)", () => {
    const nav = read("src/components/settings/SettingsHeaderSection.tsx");
    expect(nav).toContain("SETTINGS_GROUPS.map");
    expect(nav).not.toContain('"settings-name"');
  });
});

describe("settings groups — words", () => {
  it("EN and AR headings are exact, and Guests/Door match the host menu", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.settingsGroupEvent).toBe("Event");
    expect(en.settingsGroupGuests).toBe("Guests");
    expect(en.settingsGroupDoor).toBe("Door");
    expect(en.settingsGroupAccess).toBe("Access");
    expect(ar.settingsGroupEvent).toBe("المناسبة");
    expect(ar.settingsGroupGuests).toBe("الضيوف");
    expect(ar.settingsGroupDoor).toBe("الباب");
    expect(ar.settingsGroupAccess).toBe("الوصول");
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
    const access = read("src/components/settings/SettingsAccessSection.tsx");
    const bar = read("src/components/settings/SettingsSaveBar.tsx");
    expect(bar).toContain("onClick={save}");
    expect(bar).toContain("disabled={saving||!canSave}");
    expect(bar).toContain("dict.saveSettings");
    expect(bar).toContain("dict.pendingSavingSettings");
    expect(access).not.toContain("dict.saveSettings");
    // P3: PIN field moved to Night room, same rules; settings
    // keeps the anchor + pointer, no second control.
    expect(access).toContain('id="settings-pin"');
    expect(access).toContain("#place-night");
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
