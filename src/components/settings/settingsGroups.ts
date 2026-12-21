/**
 * Transform4 — settings dissolved into the organizer rooms.
 * There is no settings page: every field has exactly one home
 * room (test-pinned), the old route only redirects, and legacy
 * anchors open their room. This leaf is the single source the
 * form, the redirect and the dashboard hash map all read.
 *
 * - Home: occasion details (name, date) + delete, alone.
 * - Invitation: invite words, look, identity, the editor.
 * - Guests: what guests are asked + the reply rules.
 * - Night: hall, seating, place, map, meals, door rule.
 *   Confirmation-only has no Night room; those controls sit
 *   behind the one quiet optional line in Guests (available,
 *   never a ghost section).
 */
export type SettingsRoomId = "home" | "guests" | "invitation" | "night";

export const SETTINGS_ROOMS: Record<SettingsRoomId, readonly string[]> = {
  home: ["settings-name", "settings-date", "settings-delete"],
  guests: [
    "settings-questions",
    "settings-deadline",
    "settings-pick",
    "settings-disposition",
  ],
  invitation: [
    "settings-invite",
    "settings-wedding-film",
    "settings-theme",
    "settings-identity",
  ],
  night: [
    "settings-seating",
    "settings-venue",
    "settings-place",
    "settings-map",
    "settings-meals",
    "settings-door",
  ],
};

/** Delete belongs to Home alone, burgundy, at the bottom. */
export const SETTINGS_DELETE_ANCHOR = "settings-delete";

/**
 * Legacy anchors with no field of their own, resolved to the
 * REAL element id that replaced them (review defect 2: a legacy
 * hash must land on something that exists, never scroll to
 * nothing). Pin/access/door-link live on the Night credential
 * panel; a group lands on the first field of its old group.
 */
const LEGACY_ANCHOR: Record<string, string> = {
  "settings-pin": "night-pin",
  "settings-group-access": "night-pin",
  "settings-door-link": "night-pin",
  "settings-group-door": "settings-door",
  "settings-group-guests": "settings-deadline",
  "settings-group-event": "settings-name",
};

/**
 * The real element id a settings hash lands on. Known fields
 * pass through; legacy anchors map above; an unknown settings
 * anchor (and the bare route) lands Home — never a dead hash.
 * A non-settings id is returned as-is for the caller to judge.
 */
export function resolveSettingsAnchor(hash: string): string {
  const id = hash.replace(/^#/, "");
  if (!id) return "place-home";
  const legacy = LEGACY_ANCHOR[id];
  if (legacy) return legacy;
  for (const anchors of Object.values(SETTINGS_ROOMS)) {
    if (anchors.includes(id)) return id;
  }
  return id.startsWith("settings-") ? "place-home" : id;
}

/** Which room a settings hash belongs to; bare route → Home. */
export function roomForSettingsHash(hash: string): SettingsRoomId {
  const target = resolveSettingsAnchor(hash);
  if (target === "night-pin") return "night";
  for (const [room, anchors] of Object.entries(SETTINGS_ROOMS)) {
    if (anchors.includes(target)) return room as SettingsRoomId;
  }
  return "home";
}
