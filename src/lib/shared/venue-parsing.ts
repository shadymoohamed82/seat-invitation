/**
 * Venue-description parsing (v2.3) — the host describes the place in
 * his own words (EN or AR) and the parser fills a structured HallSpec
 * the generator can draw.
 *
 * Moved here from src/lib/parse-venue.ts (row 3 (e), feature
 * boundaries) and renamed by job: this module parses a venue
 * description. The old path stays as a legacy re-export shim.
 *
 * HOME — why shared, not the seating feature (D-3B2-1): the module
 * is pure (no db) and client components need it by value
 * (useNewEventForm, and custom-venue.ts via SettingsForm) — behind
 * the seating barrel it pulled `pg` into the client bundle and the
 * build failed (build-3e.log). So the implementation lives in
 * shared, exactly like demo-layout.ts (D-3B1-3) and the (a) leaves
 * (D-3B1-2), and the seating public index re-exports it: the API
 * surface is the seating feature's, the home is shared.
 *
 * Deliberately boring, same discipline as parse-guest-list.ts: regexes
 * over normalised text, a fixed field list, no heuristics that cannot
 * be written as a test. It never invents tables to reach a guest
 * count, never silently drops what it did not understand (that text
 * comes back as `unparsed`), and every field says whether it was
 * UNDERSTOOD (matched explicitly) or ASSUMED (filled from a default)
 * — the review screen shows the difference, so the host spots a
 * misread before anything goes live.
 *
 * What it cannot do (said plainly in the UI, not hidden): understand
 * atmosphere ("a cozy hall with warm lights"), read a photo, infer a
 * number it was not told, or resolve contradictions — for a field the
 * LAST number in the text wins, and the review screen shows the
 * number plainly.
 *
 * Shape (row 3 (e) split): parseVenueDescription used to be one
 * 544-line function. It is now an orchestrator over named steps, one
 * per clause type, sharing a ParseState. The steps run in the exact
 * order the original scans ran in — the order is behaviour (the last
 * number wins, kind-bound chairs filter round candidates) — so do
 * not reorder them.
 *
 * Module split (check7 slice A, file-size ratchet — this file was
 * 1045 lines): the implementation lives in verbatim siblings behind
 * this facade, and this path/API is unchanged for every importer —
 * venue-parsing-spec.ts (HallSpec + spec helpers),
 * venue-parsing-words.ts (EN/AR vocabulary + ParseState),
 * venue-parsing-scans.ts (one scan step per clause type),
 * venue-parsing-resolve.ts (resolution + parseVenueDescription).
 */
import { normaliseDigits } from "./normalise-digits";

export {
  DEFAULT_HALL_SPEC,
  MAX_VENUE_DESCRIPTION_CHARS,
  assumedFields,
  capacityNoteFor,
  hallSpecSeatTotal,
  type EntrancePosition,
  type HallSpec,
  type HallSpecField,
  type ParsedVenueDescription,
  type StagePosition,
  type TableGroup,
} from "./venue-parsing-spec";
export { parseVenueDescription } from "./venue-parsing-resolve";
