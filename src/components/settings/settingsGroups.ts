/**
 * Settings division (Details Wave 2 slice 6) — the four headings
 * the settings page groups under, in host-journey order:
 * Event المناسبة · Guests الضيوف · Door الباب · Access الوصول,
 * with delete alone at the bottom. Headings/division only: every
 * field keeps its anchor id and its save path; this leaf only
 * names which group each field belongs to, so the form, the
 * sticky nav and the tests all read the same division.
 *
 * The grouping is the host's mental model:
 * - Event: the event itself — name, date, meals, invitation,
 *   questions, look, organizer identity, seating, venue, place,
 *   map.
 * - Guests: the rules that govern guests and their replies — the
 *   numbers deadline, how guests pick seats (instant/approval),
 *   and what happens to pending requests after the deadline.
 * - Door: how guests get in — the door rule (QR / name list).
 * - Access: who may open the door page — the door PIN. The form's
 *   one save button sits at the end of this last group; it still
 *   saves the whole form, exactly as before.
 */
export type SettingsGroupId = "event" | "guests" | "door" | "access";

export interface SettingsGroupDef {
  id: SettingsGroupId;
  /** Section anchor (`#settings-group-guests` etc.). */
  anchor: string;
  /** Dictionary key of the heading. Guests/Door reuse the host
   *  menu's words (menuGuests/menuDoor) — one vocabulary. */
  titleKey:
    | "settingsGroupEvent"
    | "settingsGroupGuests"
    | "settingsGroupDoor"
    | "settingsGroupAccess";
  /** Field anchor ids in render order. Every settings field
   *  belongs to exactly one group (test-pinned). */
  fields: readonly string[];
}

export const SETTINGS_GROUPS: readonly SettingsGroupDef[] = [
  {
    id: "event",
    anchor: "settings-group-event",
    titleKey: "settingsGroupEvent",
    // S-B one editor order: operational facts first (name/date
    // → hall → meals → questions → place/map), then design
    // (look → identity) inside the editor at the group's end.
    fields: [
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
    ],
  },
  {
    id: "guests",
    anchor: "settings-group-guests",
    titleKey: "settingsGroupGuests",
    fields: ["settings-deadline", "settings-pick", "settings-disposition"],
  },
  {
    id: "door",
    anchor: "settings-group-door",
    titleKey: "settingsGroupDoor",
    fields: ["settings-door"],
  },
  {
    id: "access",
    anchor: "settings-group-access",
    titleKey: "settingsGroupAccess",
    fields: ["settings-pin"],
  },
];

/** Delete belongs to no group: alone, burgundy, at the bottom. */
export const SETTINGS_DELETE_ANCHOR = "settings-delete";
