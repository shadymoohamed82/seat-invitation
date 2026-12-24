/**
 * World composition — the launch occasions as OBJECTS (design
 * lane C, Slice A; plan invitation-studio-hall §3.1-3.4, §4).
 *
 * occasion-worlds.ts owns palette/copy/sample; this leaf owns the
 * composition contract each launch world is built from: the closed
 * object the guest taps, its one distinct element, the opening
 * transformation, name voices per language, date treatment,
 * scroll chapters, reply shape, and where the ~10% accent may
 * appear. Four worlds, four silhouettes — never one card skeleton
 * recoloured with a swapped motif.
 *
 * Presentation only. Capability still branches on DATA: a chapter
 * listed here exists only when its data does (photos, programme,
 * place, hall are independent opt-ins; absent = clean absence, no
 * ghost step). Non-launch occasions (katb-kitab, henna, baby…)
 * have no composition yet and keep their ceremony config — they
 * inherit this contract later, never shown as launch doors.
 */
import type { Dict } from "../i18n-core";

export const LAUNCH_WORLD_KEYS = [
  "wedding",
  "engagement",
  "birthday",
  "graduation",
] as const;

export type LaunchWorldKey = (typeof LAUNCH_WORLD_KEYS)[number];

export interface WorldComposition {
  key: LaunchWorldKey;
  /** The physical object on the guest's first screen. */
  closedObject:
    | "sealed-arch"        // wedding: arch envelope, initials seal
    | "ribbon-card"        // engagement: wrapped card, ribbon crossing
    | "candle-tiers"       // birthday: tier block, candle row on it
    | "certificate-folio"; // graduation: double-rule folio, rosette
  /** The one distinct element (Waheed); everything else supports it. */
  distinctElement:
    | "initials-seal"
    | "ribbon-knot"
    | "candle-row"
    | "rosette";
  opening: {
    gesture: "tap-object";
    /** What physically happens — transform/opacity only, one-shot. */
    transform:
      | "seal-crack"     // seal splits, veil lifts, card rises
      | "ribbon-slide"   // ribbon slides to the start edge, away
      | "candles-light"  // flames light once, then still
      | "folio-open";    // folio opens, rosette revealed
    /** Tap → open state. Hard ceiling 900ms; drives the real timer. */
    motionMs: number;
    /** A guest who already opened lands open — no replay theatre. */
    returnVisit: "skip";
    /** Reduced motion = the final frame instantly, never hidden. */
    reducedMotion: "final-frame";
  };
  /** Composition axis: engagement is start-aligned editorial. */
  align: "center" | "start";
  /**
   * Name voice per language (§3.8). Arabic is composed, not
   * translated: Amiri weight/leading separates wedding /
   * engagement / graduation; birthday Arabic is Cairo Bold.
   * Never letter-spacing, uppercase or italic synthesis in Arabic.
   */
  nameVoice: {
    en: "script" | "serif-italic" | "modern-poster" | "engraved-caps";
    ar: "amiri-ceremonial" | "amiri-light" | "cairo-bold" | "amiri-bold";
  };
  /** How the date is set in the world's own furniture. */
  dateTreatment:
    | "foil-numeral-cells" // wedding: foil day numeral + countdown cells
    | "ribbon-line"        // engagement: date under the ribbon rule
    | "tier-block"         // birthday: date sits on the cake tier
    | "date-stamp";        // graduation: stamped, bordered, still
  /**
   * Scroll chapters in order. Each exists only when its data does
   * (hero always; countdown/programme/location/gallery by opt-in;
   * reply while replies are open). Hall, when the host turned it
   * on, is a chapter of this same invitation — never a ghost.
   */
  chapters: readonly (
    | "hero" | "countdown" | "programme" | "location" | "gallery" | "reply"
  )[];
  /**
   * Slice C chapter furniture — how a scroll chapter is framed in
   * this world's material, the small marker that heads it, and the
   * shape photos take inside it. Data, not four forked components:
   * one sections renderer reads these; wedding arch chapters,
   * engagement ribbon thread, birthday poster tiers, graduation
   * certificate sections. Essential facts render immediately —
   * the frame never gates content behind motion.
   */
  chapterFrame:
    | "arch-paper"     // wedding: arch-crowned paper chapter
    | "ribbon-thread"  // engagement: ribbon becomes the thread spine
    | "poster-tier"    // birthday: stacked cake-tier block
    | "folio-section"; // graduation: double-rule certificate section
  chapterMarker: "diamond" | "knot" | "candle" | "rosette";
  photoShape: "arch" | "soft-arch" | "tilted-print" | "framed";
  /**
   * Reply shape as persona data (Slice C renders it in-world;
   * confirm logic is untouched). Maybe exists only where the
   * persona really says maybe — engagement. Meal/party questions
   * exist only when the host offered them (data, not this label).
   */
  reply: {
    verbKey: keyof Dict;
    /** The world's own accept/decline words (Slice C). Presentation
     *  only — attending stays a boolean; an engagement "maybe"
     *  would be RSVP logic and is deliberately not invented here. */
    acceptKey: keyof Dict;
    declineKey: keyof Dict;
    maybe: boolean;
    partySize: boolean;
  };
  /**
   * The one next step's verb. Per-world verbs ("Tap to untie",
   * "Tap to light the candles") need new dict keys — coordinator
   * owns that addition (en/ar parity); until then every world
   * honestly uses the existing tap-to-open verb.
   */
  tapVerbKey: keyof Dict;
  /**
   * Where the measured ~10% accent may appear — and nowhere else.
   * Gold is wedding's accent; rose/teal/navy worlds never borrow
   * it (accent text IS the world accent, AA-verified in tests).
   */
  accentOn: readonly (
    | "distinct-element" | "hairline" | "date" | "reply-verb"
  )[];
}

const C = (c: WorldComposition) => c;

export const WORLD_COMPOSITIONS: Record<LaunchWorldKey, WorldComposition> = {
  wedding: C({
    key: "wedding",
    closedObject: "sealed-arch",
    distinctElement: "initials-seal",
    opening: {
      gesture: "tap-object", transform: "seal-crack", motionMs: 680,
      returnVisit: "skip", reducedMotion: "final-frame",
    },
    align: "center",
    nameVoice: { en: "script", ar: "amiri-ceremonial" },
    dateTreatment: "foil-numeral-cells",
    chapters: ["hero", "countdown", "programme", "location", "gallery", "reply"],
    chapterFrame: "arch-paper", chapterMarker: "diamond", photoShape: "arch",
    reply: { verbKey: "invitationReplyVerb", acceptKey: "replyAcceptWedding", declineKey: "replyDeclineWedding", maybe: false, partySize: true },
    tapVerbKey: "filmTapToOpen",
    accentOn: ["distinct-element", "hairline", "date", "reply-verb"],
  }),
  engagement: C({
    key: "engagement",
    closedObject: "ribbon-card",
    distinctElement: "ribbon-knot",
    opening: {
      gesture: "tap-object", transform: "ribbon-slide", motionMs: 700,
      returnVisit: "skip", reducedMotion: "final-frame",
    },
    align: "start",
    nameVoice: { en: "serif-italic", ar: "amiri-light" },
    dateTreatment: "ribbon-line",
    chapters: ["hero", "countdown", "programme", "location", "gallery", "reply"],
    chapterFrame: "ribbon-thread", chapterMarker: "knot", photoShape: "soft-arch",
    reply: { verbKey: "invitationReplyVerb", acceptKey: "replyAcceptEngagement", declineKey: "filmCantCome", maybe: true, partySize: true },
    tapVerbKey: "ceremonyTapUntie",
    accentOn: ["distinct-element", "hairline", "reply-verb"],
  }),
  birthday: C({
    key: "birthday",
    closedObject: "candle-tiers",
    distinctElement: "candle-row",
    opening: {
      gesture: "tap-object", transform: "candles-light", motionMs: 560,
      returnVisit: "skip", reducedMotion: "final-frame",
    },
    align: "center",
    nameVoice: { en: "modern-poster", ar: "cairo-bold" },
    dateTreatment: "tier-block",
    chapters: ["hero", "countdown", "programme", "location", "gallery", "reply"],
    chapterFrame: "poster-tier", chapterMarker: "candle", photoShape: "tilted-print",
    reply: { verbKey: "invitationReplyVerb", acceptKey: "replyAcceptBirthday", declineKey: "filmCantCome", maybe: false, partySize: true },
    tapVerbKey: "ceremonyTapLightCandles",
    accentOn: ["distinct-element", "date", "reply-verb"],
  }),
  graduation: C({
    key: "graduation",
    closedObject: "certificate-folio",
    distinctElement: "rosette",
    opening: {
      gesture: "tap-object", transform: "folio-open", motionMs: 560,
      returnVisit: "skip", reducedMotion: "final-frame",
    },
    align: "center",
    nameVoice: { en: "engraved-caps", ar: "amiri-bold" },
    dateTreatment: "date-stamp",
    chapters: ["hero", "countdown", "programme", "location", "gallery", "reply"],
    chapterFrame: "folio-section", chapterMarker: "rosette", photoShape: "framed",
    reply: { verbKey: "invitationReplyVerb", acceptKey: "filmComing", declineKey: "filmCantCome", maybe: false, partySize: true },
    tapVerbKey: "filmTapToOpen",
    accentOn: ["distinct-element", "hairline", "reply-verb"],
  }),
};

/** Composition for a launch world; null for non-launch occasions. */
export function worldComposition(
  key: string | null | undefined,
): WorldComposition | null {
  return key && (LAUNCH_WORLD_KEYS as readonly string[]).includes(key)
    ? WORLD_COMPOSITIONS[key as LaunchWorldKey]
    : null;
}
