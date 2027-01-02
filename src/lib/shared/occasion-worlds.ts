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
import type { Dict, Lang } from "../i18n-core";
import { rollingSampleInstant, rollingSampleIso } from "./rolling-sample-date";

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
  /** Sample countdown horizon; null = date clarity only (baby),
   *  or the countdown derives from sampleAt instead (henna). */
  countdownDays: number | null;
  /** Concrete sample moment (ISO, Cairo offset) — the ONE source
   *  for both the displayed date and the countdown target, so the
   *  two can never disagree. dateKey then carries only the time
   *  phrase ("eight in the evening"); the weekday/day/month/year
   *  are formatted from this instant per language. */
  sampleAt?: string;
  /** Katb-kitab counts quietly: days only, no ticking theatre. */
  countdownQuiet?: boolean;
  /** Multi-day sample (conference): label spans sampleAt..+days,
   *  year included, formatted from the one instant. */
  sampleRangeDays?: number;
  /** Date clarity only (baby): sampleAt displays, never counts. */
  noCountdown?: boolean;
}

const W = (w: OccasionWorld) => w;

export const OCCASION_WORLDS: Record<WorldKey, OccasionWorld> = {
  wedding: W({
    key: "wedding", layout: "arch", typeVoice: "script", hero: "arch-top",
    palette: { ground: "#F0E2C4", ink: "#2E2118", muted: "#5F4A32", accent: "#7A5514", soft: "#E2CCA0" },
    eyebrowKey: "worldWeddingEyebrow", inviteKey: "worldWeddingInvite",
    dateKey: "worldWeddingDate", venueKey: "worldWeddingVenue", noteKey: "worldWeddingNote",
    programmeKeys: ["worldWeddingProg1", "worldWeddingProg2", "worldWeddingProg3"],
    countdownDays: null, sampleAt: "2027-06-18T19:00:00+03:00",
  }),
  engagement: W({
    key: "engagement", layout: "ribbon", typeVoice: "serif", hero: "full-bleed",
    // Invite35 Rose Garden: dawn-rose material (board 03) —
    // ink/muted/accent AA on ground and soft (tests pin ratios).
    palette: { ground: "#FDEEF2", ink: "#571C33", muted: "#7A4459", accent: "#9C1C4E", soft: "#FFD9E6" },
    eyebrowKey: "worldEngagementEyebrow", inviteKey: "worldEngagementInvite",
    dateKey: "worldEngagementDate", venueKey: "worldEngagementVenue", noteKey: "worldEngagementNote",
    programmeKeys: ["worldEngagementProg1", "worldEngagementProg2", "worldEngagementProg3"],
    countdownDays: null, sampleAt: "2027-05-09T20:00:00+03:00",
  }),
  "katb-kitab": W({
    key: "katb-kitab", layout: "curtain", typeVoice: "serif", hero: "frame-top",
    palette: { ground: "#F7F3EA", ink: "#26302A", muted: "#525F53", accent: "#7C6A3A", soft: "#E6DFC9" },
    eyebrowKey: "worldKatbKitabEyebrow", inviteKey: "worldKatbKitabInvite",
    dateKey: "worldKatbKitabDate", venueKey: "worldKatbKitabVenue", noteKey: "worldKatbKitabNote",
    programmeKeys: ["worldKatbKitabProg1", "worldKatbKitabProg2", "worldKatbKitabProg3"],
    countdownDays: null, countdownQuiet: true, sampleAt: "2027-05-22T19:30:00+03:00",
  }),
  henna: W({
    key: "henna", layout: "pattern", typeVoice: "display", hero: "side-band",
    palette: { ground: "#4A1220", ink: "#F7E8D5", muted: "#D9B48F", accent: "#D9A441", soft: "#5E1B2C" },
    eyebrowKey: "worldHennaEyebrow", inviteKey: "worldHennaInvite",
    dateKey: "worldHennaDate", venueKey: "worldHennaVenue", noteKey: "worldHennaNote",
    programmeKeys: ["worldHennaProg1", "worldHennaProg2", "worldHennaProg3"],
    // Friday 11 June 2027, 8pm Cairo — the week before the wedding
    // sample (Fri 18 June 2027). Display + countdown share this.
    countdownDays: null, sampleAt: "2027-06-11T20:00:00+03:00",
  }),
  birthday: W({
    key: "birthday", layout: "numeral", typeVoice: "modern", hero: "numeral-back",
    // Invite35 Party Poster: warm ticket ground under the sunset
    // field; facts sit on the ticket, accent text AA on both.
    palette: { ground: "#FFF0D6", ink: "#571F10", muted: "#7A4A2B", accent: "#B83A1E", soft: "#FFE3B8" },
    eyebrowKey: "worldBirthdayEyebrow", inviteKey: "worldBirthdayInvite",
    dateKey: "worldBirthdayDate", venueKey: "worldBirthdayVenue", noteKey: "worldBirthdayNote",
    programmeKeys: ["worldBirthdayProg1", "worldBirthdayProg2", "worldBirthdayProg3"],
    countdownDays: null, sampleAt: "2027-05-31T19:00:00+03:00",
  }),
  graduation: W({
    key: "graduation", layout: "certificate", typeVoice: "display", hero: "frame-top",
    // Invite35 Violet Academic: violet-night material, lavender
    // plaque soft; ink/muted/accent AA on the night ground.
    palette: { ground: "#1D1445", ink: "#EFEAFF", muted: "#C9B8FF", accent: "#9C7FF0", soft: "#2A1A6E" },
    eyebrowKey: "worldGraduationEyebrow", inviteKey: "worldGraduationInvite",
    dateKey: "worldGraduationDate", venueKey: "worldGraduationVenue", noteKey: "worldGraduationNote",
    programmeKeys: ["worldGraduationProg1", "worldGraduationProg2", "worldGraduationProg3"],
    countdownDays: null, sampleAt: "2027-07-06T18:00:00+03:00",
  }),
  "baby-shower": W({
    key: "baby-shower", layout: "cloud", typeVoice: "serif", hero: "scallop-top",
    palette: { ground: "#F2F6F4", ink: "#2E3D3A", muted: "#576B64", accent: "#4A7260", soft: "#DCE9E0" },
    eyebrowKey: "worldBabyShowerEyebrow", inviteKey: "worldBabyShowerInvite",
    dateKey: "worldBabyShowerDate", venueKey: "worldBabyShowerVenue", noteKey: "worldBabyShowerNote",
    programmeKeys: ["worldBabyShowerProg1", "worldBabyShowerProg2", "worldBabyShowerProg3"],
    countdownDays: null, noCountdown: true, sampleAt: "2027-05-17T17:00:00+03:00",
  }),
  "annual-dinner": W({
    key: "annual-dinner", layout: "ledger", typeVoice: "modern", hero: "ledger-top",
    palette: { ground: "#171310", ink: "#F3EAD8", muted: "#B8A88E", accent: "#C9A227", soft: "#26201A" },
    eyebrowKey: "worldDinnerEyebrow", inviteKey: "worldDinnerInvite",
    dateKey: "worldDinnerDate", venueKey: "worldDinnerVenue", noteKey: "worldDinnerNote",
    programmeKeys: [], countdownDays: null, sampleAt: "2027-06-12T19:00:00+03:00",
  }),
  conference: W({
    key: "conference", layout: "agenda", typeVoice: "modern", hero: "ledger-top",
    palette: { ground: "#F6F5F1", ink: "#1D1D1A", muted: "#55554E", accent: "#31556E", soft: "#E3E7EA" },
    eyebrowKey: "worldConferenceEyebrow", inviteKey: "worldConferenceInvite",
    dateKey: "worldConferenceDate", venueKey: "worldConferenceVenue", noteKey: "worldConferenceNote",
    programmeKeys: [], countdownDays: null,
    // Tue 8 – Wed 9 June 2027, 9am Cairo — the year rides the
    // label like every sibling world (Efficiency37 defect 3).
    sampleAt: "2027-06-08T09:00:00+03:00", sampleRangeDays: 1,
  }),
  "standing-reception": W({
    key: "standing-reception", layout: "terrace", typeVoice: "serif", hero: "full-bleed",
    palette: { ground: "#F5F2E4", ink: "#2C382A", muted: "#4E5E4B", accent: "#755A2B", soft: "#E4DFC4" },
    eyebrowKey: "worldReceptionEyebrow", inviteKey: "worldReceptionInvite",
    dateKey: "worldReceptionDate", venueKey: "worldReceptionVenue", noteKey: "worldReceptionNote",
    programmeKeys: [], countdownDays: null, sampleAt: "2027-06-20T20:00:00+03:00",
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

/** The world's sample moment, rolled forward by whole years so
 *  it never rots into the past (D6). Null when the world has no
 *  concrete sample moment. The sample ceremony should read its
 *  event date from here too (one source, never a mismatch). */
export function rollingWorldSampleAt(
  world: OccasionWorld, now: number = Date.now(),
): string | null {
  return world.sampleAt ? rollingSampleIso(world.sampleAt, now) : null;
}

/** Displayed sample date. With sampleAt, the calendar date is
 *  formatted from the rolled instant (Africa/Cairo) and dateKey
 *  supplies only the time phrase; without it, dateKey is the
 *  whole line. */
export function worldDateLabel(
  world: OccasionWorld, dict: Dict, lang: Lang, now: number = Date.now(),
): string {
  if (!world.sampleAt) return dict[world.dateKey];
  // Parts, never Intl literals: server Node ICU renders en-GB
  // "Saturday, 12 June 2027" while browsers render "Saturday 12
  // June 2027" — that comma alone broke hydration on the sample.
  // Weekday/day/month/year come from Intl; punctuation is ours,
  // so server and client render byte-identical text.
  const parts = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    timeZone: "Africa/Cairo",
  }).formatToParts(new Date(rollingSampleInstant(world.sampleAt, now)));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  if (world.sampleRangeDays) {
    const end = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
      timeZone: "Africa/Cairo",
    }).formatToParts(new Date(rollingSampleInstant(world.sampleAt, now) + world.sampleRangeDays * 86_400_000));
    const endPart = (type: string) => end.find((p) => p.type === type)?.value ?? "";
    const range = `${part("weekday")} ${part("day")} – ${endPart("weekday")} ${endPart("day")} ${endPart("month")} ${endPart("year")}`;
    return `${range} · ${dict[world.dateKey]}`;
  }
  const date = `${part("weekday")}${lang === "ar" ? "،" : ","} ${part("day")} ${part("month")} ${part("year")}`;
  return `${date} · ${dict[world.dateKey]}`;
}

/** Countdown target (epoch ms), or null for no countdown. A
 *  sampleAt world counts to that exact moment — the same instant
 *  worldDateLabel displays; others keep their relative horizon. */
export function worldCountdownTarget(world: OccasionWorld, now: number): number | null {
  if (world.noCountdown) return null;
  if (world.sampleAt) return rollingSampleInstant(world.sampleAt, now);
  if (world.countdownDays === null) return null;
  return now + world.countdownDays * 86_400_000 + 7 * 3_600_000 + 37 * 60_000;
}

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
