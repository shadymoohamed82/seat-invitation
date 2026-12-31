/**
 * Occasion ceremonies — pure presentation rules (slice B, 2026-12-15).
 *
 * Shady 2026-12-15: the six non-wedding occasions shared one rich
 * masthead — the same arch renamed. Research
 * (~/workspace/research_notes/invitation-ceremony-research-20261215):
 * each occasion has its own entry ritual (ribbon, curtain, henna
 * pattern, candles, certificate, cradle moon), its own layout,
 * motif, typography voice and measured 60-30-10, in our identity —
 * studied patterns, never a copied studio look. Waheed checks per
 * screen: emotion first (the name before mechanics), one distinct
 * element, one next step, choice diet, calm real imagery.
 *
 * Presentation branches on the occasion label; capability still
 * branches on DATA — photos, music, programme and hall are the
 * host's independent opt-ins and absent data leaves no ghost
 * section. Palette/eyebrow vocabulary come from occasion-worlds;
 * this file owns only the ceremony shape.
 */
import type { Dict } from "@/lib/i18n-core";

export const OCCASION_CEREMONY_KEYS = [
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
] as const;

export type OccasionCeremonyKey = (typeof OCCASION_CEREMONY_KEYS)[number];

export function isOccasionCeremony(
  eventType: string | null | undefined,
): eventType is OccasionCeremonyKey {
  return (
    eventType != null &&
    (OCCASION_CEREMONY_KEYS as readonly string[]).includes(eventType)
  );
}

export interface OccasionCeremonyConfig {
  key: OccasionCeremonyKey;
  /** The closed object the guest taps — each occasion its own. */
  opening: "ribbon" | "curtain" | "pattern" | "candles" | "certificate" | "cloud";
  /** Open-card composition; never the wedding arch. */
  layout: "ribbon-card" | "curtain-column" | "pattern-band" | "cake-tiers" | "certificate-frame" | "cloud-scallop";
  motif: "rings" | "arch-diamond" | "paisley" | "candles" | "cap" | "moon";
  programmeStyle: "ribbon-timeline" | "council" | "henna-trail" | "party" | "agenda" | "gentle";
  /** Full ticking cells, quiet days only, or date clarity only. */
  countdown: "full" | "quiet-days" | "none";
  nameVoice: "serif" | "display" | "modern";
  align: "start" | "center";
  eyebrowKey: keyof Dict;
  sealedKey: keyof Dict;
  /**
   * Accent TEXT colour, WCAG AA on the world ground/soft.
   * Invite35 worlds: rose / sunset-ink / lavender — gold stays
   * wedding's accent and is never borrowed by another world.
   */
  accentText: string;
  /** Text on the filled accent. White on rose/sunset-ink;
   *  violet-night ink on lavender; dark on henna gold. */
  onAccentText: string;
  /** Muted darkened where the world muted misses AA by a hair. */
  mutedText?: string;
}

const CONFIGS: Record<OccasionCeremonyKey, OccasionCeremonyConfig> = {
  engagement: {
    key: "engagement", opening: "ribbon", layout: "ribbon-card",
    motif: "rings", programmeStyle: "ribbon-timeline",
    countdown: "full", nameVoice: "serif", align: "start",
    eyebrowKey: "worldEngagementEyebrow",
    sealedKey: "ceremonySealedEngagement", accentText: "#9C1C4E", onAccentText: "#FFFFFF",
  },
  "katb-kitab": {
    key: "katb-kitab", opening: "curtain", layout: "curtain-column",
    motif: "arch-diamond", programmeStyle: "council",
    countdown: "quiet-days", nameVoice: "serif", align: "center",
    eyebrowKey: "worldKatbKitabEyebrow",
    sealedKey: "ceremonySealedKatbKitab", accentText: "#7C6A3A", onAccentText: "#FFFFFF",
  },
  henna: {
    key: "henna", opening: "pattern", layout: "pattern-band",
    motif: "paisley", programmeStyle: "henna-trail",
    countdown: "full", nameVoice: "display", align: "center",
    eyebrowKey: "worldHennaEyebrow",
    sealedKey: "ceremonySealedHenna", accentText: "#D9A441", onAccentText: "#2A1D13",
  },
  birthday: {
    key: "birthday", opening: "candles", layout: "cake-tiers",
    motif: "candles", programmeStyle: "party",
    countdown: "full", nameVoice: "modern", align: "center",
    eyebrowKey: "ceremonyBirthdayEyebrow",
    sealedKey: "ceremonySealedBirthday", accentText: "#B83A1E", onAccentText: "#FFFFFF",
  },
  graduation: {
    key: "graduation", opening: "certificate", layout: "certificate-frame",
    motif: "cap", programmeStyle: "agenda",
    countdown: "full", nameVoice: "serif", align: "center",
    eyebrowKey: "worldGraduationEyebrow",
    sealedKey: "ceremonySealedGraduation", accentText: "#D8CCFF", onAccentText: "#1D1445",
  },
  "baby-shower": {
    key: "baby-shower", opening: "cloud", layout: "cloud-scallop",
    motif: "moon", programmeStyle: "gentle",
    countdown: "none", nameVoice: "serif", align: "center",
    eyebrowKey: "worldBabyShowerEyebrow",
    sealedKey: "ceremonySealedBabyShower", accentText: "#4F7261", onAccentText: "#FFFFFF", mutedText: "#54685F",
  },
};

export function occasionCeremonyConfig(
  key: OccasionCeremonyKey,
): OccasionCeremonyConfig {
  return CONFIGS[key];
}

export type OccasionSection =
  | "hero" | "countdown" | "story" | "programme" | "location"
  | "details" | "gifts" | "gallery";

/** Invite35 launch worlds — distinct material worlds (Rose
 *  Garden / Party Poster / Violet Academic). Non-launch occasions
 *  keep their ceremony shape until they inherit a world. */
export const LAUNCH_OCCASION_KEYS = [
  "engagement", "birthday", "graduation",
] as const;
export type LaunchOccasionKey = (typeof LAUNCH_OCCASION_KEYS)[number];
export function isLaunchOccasion(
  key: OccasionCeremonyKey,
): key is LaunchOccasionKey {
  return (LAUNCH_OCCASION_KEYS as readonly string[]).includes(key);
}

/** Long-name fit (Invite35): names wrap by WORD, never mid-word
 *  (the graduation sample broke inside a word at 390px). The
 *  longest word picks a size tier so that word fits the card
 *  column whole; Arabic words count the same way. */
export type NameFitTier = "name" | "nameLong" | "nameVeryLong";
export function nameFitTier(name: string): NameFitTier {
  const longest = name
    .split(/\s+/)
    .reduce((max, word) => Math.max(max, [...word].length), 0);
  if (longest >= 14) return "nameVeryLong";
  if (longest >= 10) return "nameLong";
  return "name";
}

export interface OccasionFacts {
  photoCount: number;
  programmeCount: number;
  hasVenue: boolean;
  countdownLive: boolean;
  /** Host added a place/directions without a hall (slice A). */
  hasPlace?: boolean;
  /** Invite35 restored chapters: host words exist (story /
   *  practical details / gifts). Absent = no ghost chapter. */
  hasStory?: boolean;
  hasDetails?: boolean;
  hasGifts?: boolean;
}

export interface OccasionSectionPrefs {
  sectionOrder?: readonly string[];
  hiddenSections?: readonly string[];
}

/** Research order; a section exists only when its data does. The
 *  baby welcome never counts down — the date itself is the clarity
 *  the family needs (sebou comes days after the birth). */
export function occasionSections(
  key: OccasionCeremonyKey,
  facts: OccasionFacts,
  prefs?: OccasionSectionPrefs,
): OccasionSection[] {
  const hidden = new Set(prefs?.hiddenSections ?? []);
  const sections: OccasionSection[] = ["hero"];
  if (
    facts.countdownLive && CONFIGS[key].countdown !== "none" &&
    !hidden.has("countdown")
  ) {
    sections.push("countdown");
  }
  // Below the hero card the host's editor order rules (slice A):
  // programme / place / gallery in the sequence they arranged,
  // removed sections absent, empty sections absent. A place the
  // host typed (no hall) is a real location section — directions
  // must not need a venue row to exist.
  // Chapter order (Invite35): Us, briefly (story) → how the
  // night flows (programme) → your place (location) → good to
  // know (details) → gifts → moments (gallery). The host's
  // editor order still overrides this default ranking.
  const present: OccasionSection[] = [];
  if (facts.hasStory) present.push("story");
  if (facts.programmeCount > 0) present.push("programme");
  if (facts.hasVenue || facts.hasPlace) present.push("location");
  if (facts.hasDetails) present.push("details");
  if (facts.hasGifts) present.push("gifts");
  // The first photo is the hero; the gallery is the rest.
  if (facts.photoCount > 1) present.push("gallery");
  const order = prefs?.sectionOrder ?? [];
  const ranked = present
    .filter((id) => !hidden.has(id))
    .sort((a, b) => {
      const rank = (id: OccasionSection) => {
        const i = order.indexOf(id);
        return i < 0 ? present.indexOf(id) + order.length : i;
      };
      return rank(a) - rank(b);
    });
  return [...sections, ...ranked];
}

/** Whole days ahead for the quiet katb-kitab count; null once the
 *  day has passed or the date cannot be read — never negative. */
export function daysUntil(iso: string, now: Date): number | null {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;
  const startOf = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(target) - startOf(now)) / 86_400_000);
  return days >= 0 ? days : null;
}

/**
 * Ms until the next instant something rendered from `now` changes,
 * or null when nothing will — the ceremony's one wake-up cadence.
 * Full wakes at the displayed-minute flip (no seconds are shown, so
 * a fixed interval was half identical renders and up to its period
 * late); quiet-days at local midnight or the event start, whichever
 * first (the day count, then the section itself, drops); none at
 * the event start (the calendar link drops). Every mode then wakes
 * once a day after the event — when replies close and the lifecycle
 * notice replaces the reply verb — and never again; an unreadable
 * date never ticks. Each wake recomputes from the wall clock, so
 * tab sleep and clock jumps cannot accumulate drift. Far wakes cap
 * at a day: a raw multi-month setTimeout overflows 2^31-1 ms and
 * fires immediately, spinning the whole ceremony.
 */
export function ceremonyTickDelayMs(
  countdown: OccasionCeremonyConfig["countdown"],
  eventDateIso: string,
  nowMs: number,
): number | null {
  const target = new Date(eventDateIso).getTime();
  if (!Number.isFinite(target) || !Number.isFinite(nowMs)) return null;
  const DAY_MS = 86_400_000;
  const diff = target - nowMs;
  let delay: number;
  if (diff > 0) {
    if (countdown === "full") {
      delay = (diff % 60_000) + 1;
    } else if (countdown === "quiet-days") {
      const now = new Date(nowMs);
      const midnight = new Date(
        now.getFullYear(), now.getMonth(), now.getDate() + 1,
      ).getTime();
      delay = Math.min(midnight - nowMs, diff) + 1;
    } else {
      delay = diff + 1;
    }
  } else if (nowMs < target + DAY_MS) {
    // The night itself: one last wake when replies close (the
    // lifecycle leaf's day-after boundary), then silence.
    delay = target + DAY_MS - nowMs + 1;
  } else {
    return null;
  }
  return Math.min(delay, DAY_MS);
}

/** WCAG contrast ratio between two hex colours — the measured
 *  60-30-10 proof, asserted in tests for every occasion pair. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channel = (i: number) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
