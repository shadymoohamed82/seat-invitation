/**
 * New-event venue-preview derivations (check12 slice A): extracted
 * verbatim from useNewEventForm — the selected venue, dark-aware
 * preview theme, shape, canonical round default, hall-type cards,
 * picker ordering and theme line. Pure: same inputs, same outputs;
 * hook state (step, dark) stays in the hook.
 */
import { OFFERED_HALL_TYPES } from "@/lib/shared/layout-generation";
import {
  orderedVenues as orderVenues,
  orderHallTypeVenues,
  themeLineFor,
} from "@/lib/shared/new-event-presets";
import { toDarkTheme, type Venue, type VenueTheme } from "@/lib/types";

export function deriveNewEventPreview(args: {
  venues: Venue[];
  venueId: string;
  dict: Parameters<typeof themeLineFor>[1];
  lang: Parameters<typeof themeLineFor>[2];
  dark: boolean;
}) {
  const { venues, venueId, dict, lang, dark } = args;
  const selected = venues.find((v) => v.id === venueId);
  // The mini maps are previews of what the guest will see — in dark
  // mode they preview the dark-derived palette, not the light one.
  const previewTheme = (t: VenueTheme) => (dark ? toDarkTheme(t) : t);
  const shape = selected?.layout ?? "round";
  // The shape preview shows the CANONICAL venue of that shape — the
  // Grand Hall for round tables (the demo venue, the classic dinner
  // look). NOT the first venue the database happens to return: that
  // is the Metropolitan Ballroom (black & gold), and a dark map would
  // make "round tables" look like a dark theme instead of a shape.
  // Falls back gracefully if a venue id is ever missing. v2.23: the
  // cinema shape was retired, so there is no second shape card.
  const roundDefault =
    venues.find((v) => v.id === "grand-hall") ??
    venues.find((v) => v.layout === "round") ??
    venues[0];
  // v2.6 (P0-5): the four hall types, each a seeded venue row
  // with its own generated map — "Gala — 120" is one tap. Retired
  // hall types on old rows are never offered (OFFERED_HALL_TYPES).
  // v2.23 (F16): the cards render in the approved picker order —
  // Gala, Cabaret, Garden, Banquet — not the database's alphabetical
  // order (Banquet Hall would sort first).
  const hallTypeVenues = orderHallTypeVenues(
    venues.filter(
      (v) => v.hallType && (OFFERED_HALL_TYPES as string[]).includes(v.hallType),
    ),
  );
  const orderedVenues = (list: Venue[]) => orderVenues(list);
  const themeLine = (venue: Venue) => themeLineFor(venue, dict, lang);
  return {
    selected,
    previewTheme,
    shape,
    roundDefault,
    hallTypeVenues,
    orderedVenues,
    themeLine,
  };
}
