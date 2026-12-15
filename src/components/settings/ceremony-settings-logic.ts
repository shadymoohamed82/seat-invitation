/**
 * Ceremony settings mode — pure rules (slice L4).
 *
 * Persona-true host wiring for the rich ceremony data
 * (photos/programme/music): a wedding host edits the wedding
 * film; the six occasion hosts (engagement, katb-kitab, henna,
 * birthday, graduation, baby-shower) edit THEIR ceremony — same
 * stored shape, same ceremony feed, occasion words, and only the
 * fields their guests actually see. Every other event (company
 * dinner, conference, unlabelled) is not offered a wedding film
 * at all — unless it already carries rich content from before,
 * which is never stranded: it stays editable ("legacy").
 * Capability follows data; the label only picks vocabulary.
 */
import {
  MAX_PROGRAMME_ROWS,
  filmHasContent,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";

export const OCCASION_SETTINGS_KEYS = [
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
] as const;

export type CeremonySettingsMode = "wedding" | "occasion" | "legacy" | "hidden";

export function ceremonySettingsMode(
  eventType: string | null | undefined,
  film: WeddingFilm | null | undefined,
): CeremonySettingsMode {
  if (eventType === "wedding") return "wedding";
  if (
    eventType != null &&
    (OCCASION_SETTINGS_KEYS as readonly string[]).includes(eventType)
  ) {
    return "occasion";
  }
  return filmHasContent(film) ? "legacy" : "hidden";
}

/**
 * What an occasion save writes: the full film round-trips (stored
 * wedding-era fields are preserved, never silently erased), but
 * the wedding-film switch is forced off — an occasion guest opens
 * the occasion ceremony, never the wedding film phases. Adding
 * photos/programme/music is the opt-in; showInCeremony is the
 * explicit hide, exactly as for weddings.
 */
export function filmForOccasionSave(film: WeddingFilm): WeddingFilm {
  return { ...film, enabled: false };
}

export interface ProgrammeRow {
  time: string;
  labelEn: string;
  labelAr: string;
}

export function addProgrammeRow(program: ProgrammeRow[]): ProgrammeRow[] {
  if (program.length >= MAX_PROGRAMME_ROWS) return program;
  return [...program, { time: "", labelEn: "", labelAr: "" }];
}

export function removeProgrammeRow(
  program: ProgrammeRow[],
  index: number,
): ProgrammeRow[] {
  return program.filter((_, i) => i !== index);
}

export function updateProgrammeRow(
  program: ProgrammeRow[],
  index: number,
  patch: Partial<ProgrammeRow>,
): ProgrammeRow[] {
  return program.map((row, i) => (i === index ? { ...row, ...patch } : row));
}
