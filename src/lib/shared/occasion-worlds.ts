/**
 * Occasion worlds — pure leaf (client-safe).
 *
 * Shady 2026-12-15: templates were all the same shape recoloured;
 * henna/graduation were a mess with no focus. Each occasion — and
 * each persona world beside them (companies, conferences, halls) —
 * is its OWN world: layout composition, typography voice,
 * motif/ornament, measured 60-30-10 colour, copy language and
 * sample content. Derived from the ceremony research
 * (~/workspace/research_notes/invitation-ceremony-research-20261215)
 * + Waheed checks: emotion first, one distinct element, one next
 * step, choice diet, calm real imagery. Study-never-copy.
 *
 * Presentation only: capability still branches on DATA (hall,
 * seating, meals, door stay independent opt-ins). A world never
 * forces a feature and never shows internal badges to a guest —
 * copy here is human occasion language in EN or AR, never both.
 */
import type { Dict } from "../i18n-core";

export type WorldKey =
  | "wedding" | "engagement" | "katb-kitab" | "henna" | "birthday"
  | "graduation" | "baby-shower" | "annual-dinner" | "conference"
  | "standing-reception" | "halls";

export type WorldLayout =
  | "arch"        // wedding: names centred under an arch, formal-warm
  | "ribbon"      // engagement: brighter, rings/ribbon, relaxed
  | "curtain"     // katb-kitab: quiet curtain sides, dignity first
  | "pattern"     // henna: saturated pattern band, burgundy/emerald/gold
  | "numeral"     // birthday: the age numeral is the hero
  | "certificate" // graduation: certificate frame, deep + gold, proud
  | "cloud"       // baby: cloud/moon scallop, tender, neutral
  | "ledger"      // companies dinner: editorial ledger, seats/meals
  | "agenda"      // conference: agenda lines, ink on paper
  | "terrace"     // standing reception: open terrace, sun arc
  | "hallframe";  // halls: the room framed, owner's library

export interface OccasionWorld {
  key: WorldKey;
  layout: WorldLayout;
  /** Measured 60 ground / 30 ink / 10 accent, declared per world. */
  palette: { ground: string; ink: string; muted: string; accent: string; soft: string };
  /** Typography voice for the one distinct element (the name). */
  typeVoice: "script" | "serif" | "modern" | "display";
  /** Hero composition: where the photo sits in the invitation. */
  hero: "arch-top" | "full-bleed" | "side-band" | "numeral-back" | "frame-top" | "scallop-top" | "ledger-top";
  eyebrowKey: keyof Dict;
  inviteKey: keyof Dict;
  dateKey: keyof Dict;
  venueKey: keyof Dict;
  noteKey: keyof Dict;
  /** Programme lines (time · what); empty = no programme theatre. */
  programmeKeys: (keyof Dict)[];
  /** Sample countdown horizon; null = date clarity only (baby). */
  countdownDays: number | null;
  /** Katb-kitab counts quietly: days only, no ticking theatre. */
  countdownQuiet?: boolean;
}

const W = (w: OccasionWorld) => w;

export const OCCASION_WORLDS: Record<WorldKey, OccasionWorld> = {
  wedding: W({
    key: "wedding", layout: "arch", typeVoice: "script", hero: "arch-top",
    palette: { ground: "#FBF7EE", ink: "#2E2118", muted: "#6E5B45", accent: "#A9822F", soft: "#F1E6CF" },
    eyebrowKey: "worldWeddingEyebrow", inviteKey: "worldWeddingInvite",
    dateKey: "worldWeddingDate", venueKey: "worldWeddingVenue", noteKey: "worldWeddingNote",
    programmeKeys: ["worldWeddingProg1", "worldWeddingProg2", "worldWeddingProg3"],
    countdownDays: 42,
  }),
  engagement: W({
    key: "engagement", layout: "ribbon", typeVoice: "serif", hero: "full-bleed",
    palette: { ground: "#FFF6EC", ink: "#3A2418", muted: "#7A5A44", accent: "#C2703D", soft: "#F7DFC8" },
    eyebrowKey: "worldEngagementEyebrow", inviteKey: "worldEngagementInvite",
    dateKey: "worldEngagementDate", venueKey: "worldEngagementVenue", noteKey: "worldEngagementNote",
    programmeKeys: ["worldEngagementProg1", "worldEngagementProg2", "worldEngagementProg3"],
    countdownDays: 18,
  }),
  "katb-kitab": W({
    key: "katb-kitab", layout: "curtain", typeVoice: "serif", hero: "frame-top",
    palette: { ground: "#F7F3EA", ink: "#26302A", muted: "#5C6B5E", accent: "#7C6A3A", soft: "#E6DFC9" },
    eyebrowKey: "worldKatbKitabEyebrow", inviteKey: "worldKatbKitabInvite",
    dateKey: "worldKatbKitabDate", venueKey: "worldKatbKitabVenue", noteKey: "worldKatbKitabNote",
    programmeKeys: ["worldKatbKitabProg1", "worldKatbKitabProg2", "worldKatbKitabProg3"],
    countdownDays: 14, countdownQuiet: true,
  }),
  henna: W({
    key: "henna", layout: "pattern", typeVoice: "display", hero: "side-band",
    palette: { ground: "#4A1220", ink: "#F7E8D5", muted: "#D9B48F", accent: "#D9A441", soft: "#5E1B2C" },
    eyebrowKey: "worldHennaEyebrow", inviteKey: "worldHennaInvite",
    dateKey: "worldHennaDate", venueKey: "worldHennaVenue", noteKey: "worldHennaNote",
    programmeKeys: ["worldHennaProg1", "worldHennaProg2", "worldHennaProg3"],
    countdownDays: 9,
  }),
  birthday: W({
    key: "birthday", layout: "numeral", typeVoice: "modern", hero: "numeral-back",
    palette: { ground: "#FFF8E8", ink: "#33241A", muted: "#7A6250", accent: "#D96C33", soft: "#FBE3BC" },
    eyebrowKey: "worldBirthdayEyebrow", inviteKey: "worldBirthdayInvite",
    dateKey: "worldBirthdayDate", venueKey: "worldBirthdayVenue", noteKey: "worldBirthdayNote",
    programmeKeys: ["worldBirthdayProg1", "worldBirthdayProg2", "worldBirthdayProg3"],
    countdownDays: 11,
  }),
  graduation: W({
    key: "graduation", layout: "certificate", typeVoice: "serif", hero: "frame-top",
    palette: { ground: "#F4F1E6", ink: "#1E2A3A", muted: "#52627A", accent: "#A9822F", soft: "#E2D9BE" },
    eyebrowKey: "worldGraduationEyebrow", inviteKey: "worldGraduationInvite",
    dateKey: "worldGraduationDate", venueKey: "worldGraduationVenue", noteKey: "worldGraduationNote",
    programmeKeys: ["worldGraduationProg1", "worldGraduationProg2", "worldGraduationProg3"],
    countdownDays: 26,
  }),
  "baby-shower": W({
    key: "baby-shower", layout: "cloud", typeVoice: "serif", hero: "scallop-top",
    palette: { ground: "#F2F6F4", ink: "#2E3D3A", muted: "#61756F", accent: "#8FAE9B", soft: "#DCE9E0" },
    eyebrowKey: "worldBabyShowerEyebrow", inviteKey: "worldBabyShowerInvite",
    dateKey: "worldBabyShowerDate", venueKey: "worldBabyShowerVenue", noteKey: "worldBabyShowerNote",
    programmeKeys: ["worldBabyShowerProg1", "worldBabyShowerProg2", "worldBabyShowerProg3"],
    countdownDays: null,
  }),
  "annual-dinner": W({
    key: "annual-dinner", layout: "ledger", typeVoice: "modern", hero: "ledger-top",
    palette: { ground: "#171310", ink: "#F3EAD8", muted: "#B8A88E", accent: "#C9A227", soft: "#26201A" },
    eyebrowKey: "worldDinnerEyebrow", inviteKey: "worldDinnerInvite",
    dateKey: "worldDinnerDate", venueKey: "worldDinnerVenue", noteKey: "worldDinnerNote",
    programmeKeys: [], countdownDays: 21,
  }),
  conference: W({
    key: "conference", layout: "agenda", typeVoice: "modern", hero: "ledger-top",
    palette: { ground: "#F6F5F1", ink: "#1D1D1A", muted: "#55554E", accent: "#31556E", soft: "#E3E7EA" },
    eyebrowKey: "worldConferenceEyebrow", inviteKey: "worldConferenceInvite",
    dateKey: "worldConferenceDate", venueKey: "worldConferenceVenue", noteKey: "worldConferenceNote",
    programmeKeys: [], countdownDays: 30,
  }),
  "standing-reception": W({
    key: "standing-reception", layout: "terrace", typeVoice: "serif", hero: "full-bleed",
    palette: { ground: "#F5F2E4", ink: "#2C382A", muted: "#5F705C", accent: "#8A6D3B", soft: "#E4DFC4" },
    eyebrowKey: "worldReceptionEyebrow", inviteKey: "worldReceptionInvite",
    dateKey: "worldReceptionDate", venueKey: "worldReceptionVenue", noteKey: "worldReceptionNote",
    programmeKeys: [], countdownDays: 16,
  }),
  halls: W({
    key: "halls", layout: "hallframe", typeVoice: "serif", hero: "frame-top",
    palette: { ground: "#1B1712", ink: "#F3EAD8", muted: "#B8A88E", accent: "#C9A227", soft: "#2A231B" },
    eyebrowKey: "worldHallsEyebrow", inviteKey: "worldHallsInvite",
    dateKey: "worldHallsDate", venueKey: "worldHallsVenue", noteKey: "worldHallsNote",
    programmeKeys: [], countdownDays: null,
  }),
};

export const WORLD_KEYS = Object.keys(OCCASION_WORLDS) as WorldKey[];

export function occasionWorld(key: string | null | undefined): OccasionWorld | null {
  return key && (WORLD_KEYS as string[]).includes(key)
    ? OCCASION_WORLDS[key as WorldKey]
    : null;
}

/** Internal capability language never reaches a guest surface. */
export const GUEST_FORBIDDEN_BADGES = [
  "No hall", "General link", "Confirmation only", "no QR",
  "من غير قاعة", "رابط عام", "تأكيد فقط",
] as const;

/** CSS vars for a world (pure — server and client both render it). */
export function worldVars(world: OccasionWorld): Record<string, string> {
  return {
    "--w-ground": world.palette.ground,
    "--w-ink": world.palette.ink,
    "--w-muted": world.palette.muted,
    "--w-accent": world.palette.accent,
    "--w-soft": world.palette.soft,
  };
}
