/**
 * Hall identity — ONE HALL = ONE NAME = ONE COLOUR IDENTITY
 * (Notes Round 2, DESIGN §1.1/§2.1/§5.2, slice R2-2).
 *
 * This shared leaf is the single registry record per built-in hall:
 * {id, name EN/AR, city EN/AR, tagline EN/AR, identity line EN/AR,
 * themeLight, themeDark}. Everything that shows a hall reads it
 * through hallIdentity() below:
 * - the seed (src/features/seating/venue-registry.ts DEFAULT_VENUES
 *   derives name/city/tagline/theme from these records),
 * - VENUE_I18N (src/lib/i18n-core.ts derives name/city/tagline),
 * - every picker card (src/components/HallIdentityCard.tsx),
 * - mapVenue canonicalisation (a stale stored row can no longer
 *   rename or recolour a built-in hall — H2/H3).
 *
 * Client-safe by construction: the only import is the pure theme
 * maths in @/lib/types (no db, no server barrel — 1d lesson: a leaf
 * a client component needs lives in shared).
 *
 * Distinct identities (§2.1): Metropolitan = graphite + champagne,
 * Gala = black + burgundy curtain; Garden Terrace = dusk
 * blue-green outdoors, Garden Hall = day sage; Grand = ivory/gold
 * flagship, Banquet = warm sand + deep-green ink. No two offered
 * halls share a theme or a background, light or dark — proved by
 * tests/hall-identity-r2.test.ts. Ids are unchanged, so existing
 * events keep working; retired halls keep a record so an old event
 * still renders under its own name/colours, but no picker offers
 * them (RETIRED_VENUE_IDS stays the offer gate).
 *
 * The event-level look choice survives as INVITATION_LOOKS: named
 * looks (never hall names) for the Settings reframe (R2-3, H1).
 * Picking a look changes the invitation, not the hall.
 */
import { toDarkTheme, type VenueTheme } from "@/lib/types";

export type HallLang = "en" | "ar";
export type HallMode = "light" | "dark";

export interface HallIdentityRecord {
  id: string;
  nameEN: string;
  nameAR: string;
  cityEN: string;
  cityAR: string;
  taglineEN: string;
  taglineAR: string;
  /** One-line identity shown on every picker card. */
  identityEN: string;
  identityAR: string;
  themeLight: VenueTheme;
  themeDark: VenueTheme;
  /** Retired from every picker; old events keep rendering. */
  retired: boolean;
}

type RecordSeed = Omit<HallIdentityRecord, "themeDark" | "retired"> & {
  retired?: boolean;
};

function record(seed: RecordSeed): HallIdentityRecord {
  return {
    ...seed,
    themeDark: toDarkTheme(seed.themeLight),
    retired: seed.retired ?? false,
  };
}

export const HALL_IDENTITIES: HallIdentityRecord[] = [
  record({
    id: "grand-hall",
    nameEN: "The Grand Hall",
    nameAR: "القاعة الكبرى",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Round tables · Wooden dance floor · White drapery",
    taglineAR: "طاولات مستديرة · حلبة رقص خشبية · ستائر بيضاء",
    identityEN: "Ivory and gold — round tables around a wooden dance floor",
    identityAR: "عاجي وذهبي — طاولات مستديرة حول حلبة رقص خشبية",
    themeLight: {
      bg: "#FAF6EF", surface: "#FFFDF8", ink: "#3B2A1E", muted: "#6B543F",
      gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
    },
  }),
  record({
    id: "metropolitan-ballroom",
    nameEN: "Metropolitan Ballroom",
    nameAR: "قاعة متروبوليتان",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Graphite & champagne · Chandeliers · Ballroom",
    taglineAR: "جرافيت وشمبين · ثريات · قاعة رقص",
    identityEN: "Graphite and champagne — a city ballroom under chandeliers",
    identityAR: "جرافيت وشمبين — قاعة مدينة تحت الثريات",
    themeLight: {
      bg: "#26292D", surface: "#31363C", ink: "#F2EDE3", muted: "#C9C0AC",
      gold: "#D8C49A", goldDeep: "#B49B6B", burgundy: "#9C4453",
    },
  }),
  record({
    id: "garden-terrace",
    nameEN: "The Garden Terrace",
    nameAR: "شرفة الحديقة",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Outdoor · Evening · String lights",
    taglineAR: "في الهواء الطلق · مساءً · أضواء معلّقة",
    identityEN: "Dusk blue-green — outdoors under string lights",
    identityAR: "أخضر مزرق وقت الغروب — في الهواء الطلق تحت أضواء معلّقة",
    themeLight: {
      bg: "#243B3A", surface: "#2F4A47", ink: "#EEF3E6", muted: "#BFD0C0",
      gold: "#D9B96A", goldDeep: "#B9974C", burgundy: "#9C3A50",
    },
  }),
  record({
    id: "gala-hall",
    nameEN: "Charity Gala",
    nameAR: "حفل خيري",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Gala — sponsors at the front, auction at the side",
    taglineAR: "حفل خيري — الرعاة في الأمام، والمزاد على الجنب",
    identityEN: "Black and burgundy — sponsors at the front, auction at the side",
    identityAR: "أسود وعنابي — الرعاة في الأمام والمزاد على الجنب",
    themeLight: {
      bg: "#14100D", surface: "#1E1813", ink: "#F5EEDD", muted: "#B9A888",
      gold: "#D4AF37", goldDeep: "#B08D3C", burgundy: "#8E2438",
    },
  }),
  record({
    id: "garden-hall",
    nameEN: "Garden Hall",
    nameAR: "قاعة الحديقة",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Garden — clusters under the trees, paths between",
    taglineAR: "حديقة — مجموعات تحت الشجر، وممرات بينها",
    identityEN: "Day sage — clusters under the trees, paths between",
    identityAR: "أخضر نهاري هادئ — مجموعات تحت الشجر وممرات بينها",
    themeLight: {
      bg: "#E6EBDD", surface: "#F2F5EC", ink: "#24402E", muted: "#4E6B57",
      gold: "#C9A227", goldDeep: "#A8852F", burgundy: "#6D1A2D",
    },
  }),
  record({
    id: "banquet-hall",
    nameEN: "Banquet Hall",
    nameAR: "قاعة الوليمة",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Banquet — long tables, head table at the front",
    taglineAR: "وليمة — طاولات طويلة، وطاولة رئيسية في الأمام",
    identityEN: "Warm sand and deep green — long tables, head table at the front",
    identityAR: "رمل دافئ وأخضر عميق — طاولات طويلة وطاولة رئيسية في الأمام",
    themeLight: {
      bg: "#F1E3C8", surface: "#FAF1DC", ink: "#1C3527", muted: "#4C6247",
      gold: "#B98A2F", goldDeep: "#B08D3C", burgundy: "#6D1A2D",
    },
  }),
  // Retired (never offered): records stay so existing events render
  // under their own name/colours. Cabaret retired 2026-12-13;
  // Summit (cinema rows) retired v2.23.
  record({
    id: "cabaret-hall",
    nameEN: "Cabaret Hall",
    nameAR: "قاعة الكباريه",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Cabaret — every table faces the stage",
    taglineAR: "كباريه — كل طاولة بتواجه المسرح",
    identityEN: "Plum and gold — every table faces the stage",
    identityAR: "برقوقي وذهبي — كل طاولة بتواجه المسرح",
    themeLight: {
      bg: "#211722", surface: "#2D1F2E", ink: "#F3E9F0", muted: "#C4AEC0",
      gold: "#D4AF37", goldDeep: "#B08D3C", burgundy: "#A63A50",
    },
    retired: true,
  }),
  record({
    id: "summit-hall",
    nameEN: "The Summit Hall",
    nameAR: "قاعة القمة",
    cityEN: "Cairo",
    cityAR: "القاهرة",
    taglineEN: "Straight rows · Main screen · Keynotes",
    taglineAR: "صفوف مستقيمة · شاشة رئيسية · مؤتمرات",
    identityEN: "Deep navy — straight rows facing the main screen",
    identityAR: "كحلي عميق — صفوف مستقيمة أمام الشاشة الرئيسية",
    themeLight: {
      bg: "#1B2432", surface: "#243044", ink: "#EAF0F8", muted: "#AEC0D6",
      gold: "#C9A227", goldDeep: "#A8852F", burgundy: "#8E2438",
    },
    retired: true,
  }),
];

const BY_ID = new Map(HALL_IDENTITIES.map((h) => [h.id, h]));

/** The registry record for a built-in hall id, or undefined for a
 * custom/unknown hall (whose identity is its own stored data). */
export function hallRecord(id: string): HallIdentityRecord | undefined {
  return BY_ID.get(id);
}

/** Halls a picker may offer — retired halls are never in this list. */
export function offeredHallIdentities(): HallIdentityRecord[] {
  return HALL_IDENTITIES.filter((h) => !h.retired);
}

/** The venue-shaped input hallIdentity reads. Every field except id
 * is optional so template snapshots and my-halls summaries (which
 * carry a subset) resolve through the same helper. */
export interface HallIdentityInput {
  id: string;
  name?: string | null;
  nameAr?: string | null;
  city?: string | null;
  tagline?: string | null;
  capacity?: number | null;
  theme?: VenueTheme | null;
  isCustom?: boolean;
}

export interface HallIdentity {
  id: string;
  name: string;
  city: string;
  tagline: string;
  identityLine: string;
  capacity: number | null;
  theme: VenueTheme;
  isBuiltIn: boolean;
  retired: boolean;
}

/**
 * The one helper every surface reads a hall through. A built-in
 * hall's name/city/tagline/identity/colours come from its registry
 * record — a stale stored row (or another hall's theme riding a
 * template snapshot) can never rename or recolour it. A custom
 * hall's identity is its own stored data, dark-derived the same
 * way. Capacity is venue data (layout-derived), passed through.
 */
export function hallIdentity(
  venue: HallIdentityInput,
  lang: HallLang,
  mode: HallMode = "light",
): HallIdentity {
  const record = venue.isCustom ? undefined : BY_ID.get(venue.id);
  if (record) {
    return {
      id: record.id,
      name: lang === "ar" ? record.nameAR : record.nameEN,
      city: lang === "ar" ? record.cityAR : record.cityEN,
      tagline: lang === "ar" ? record.taglineAR : record.taglineEN,
      identityLine: lang === "ar" ? record.identityAR : record.identityEN,
      capacity: venue.capacity ?? null,
      theme: mode === "dark" ? record.themeDark : record.themeLight,
      isBuiltIn: true,
      retired: record.retired,
    };
  }
  const theme = venue.theme ?? HALL_IDENTITIES[0].themeLight;
  const name =
    lang === "ar" && venue.nameAr?.trim() ? venue.nameAr : (venue.name ?? "");
  return {
    id: venue.id,
    name,
    city: venue.city ?? "",
    tagline: venue.tagline ?? "",
    identityLine: venue.tagline ?? "",
    capacity: venue.capacity ?? null,
    theme: mode === "dark" ? toDarkTheme(theme) : theme,
    isBuiltIn: false,
    retired: false,
  };
}

/**
 * Named invitation looks (H1 reframe data for R2-3): the event's
 * invitation look is chosen from named looks, never hall names —
 * "changes the invitation, not the hall" (§5.2). Themes are the
 * palette family hosts already know; legacyThemes reverse-match
 * theme overrides stored before R2-2 (when the picker offered hall
 * themes under hall names) so an existing event's look still reads
 * as the look it was picked as.
 */
export interface InvitationLook {
  id: string;
  nameEN: string;
  nameAR: string;
  theme: VenueTheme;
  legacyThemes: VenueTheme[];
}

function look(
  id: string,
  nameEN: string,
  nameAR: string,
  hallId: string,
  legacyThemes: VenueTheme[] = [],
): InvitationLook {
  return { id, nameEN, nameAR, theme: BY_ID.get(hallId)!.themeLight, legacyThemes };
}

export const INVITATION_LOOKS: InvitationLook[] = [
  look("ivory", "Ivory", "عاجي", "grand-hall"),
  look("black-and-gold", "Black & Gold", "أسود وذهبي", "gala-hall"),
  look("graphite-and-champagne", "Graphite & Champagne", "جرافيت وشمبين", "metropolitan-ballroom"),
  look("garden-dusk", "Garden Dusk", "غروب الحديقة", "garden-terrace", [
    // Pre-R2-2 Garden Terrace theme, stored as an override by hosts
    // who picked it under the hall's name.
    { bg: "#EFF2E9", surface: "#FBFCF7", ink: "#2F4636", muted: "#5C7263", gold: "#C9A227", goldDeep: "#A8852F", burgundy: "#6D1A2D" },
  ]),
  look("day-sage", "Day Sage", "أخضر نهاري", "garden-hall", [
    { bg: "#E6EBDD", surface: "#F2F5EC", ink: "#24402E", muted: "#54705C", gold: "#C9A227", goldDeep: "#A8852F", burgundy: "#6D1A2D" },
  ]),
  look("warm-sand", "Warm Sand", "رمل دافئ", "banquet-hall", [
    { bg: "#F3EAD6", surface: "#FAF4E6", ink: "#3B2A1E", muted: "#6B543F", gold: "#C9A227", goldDeep: "#B08D3C", burgundy: "#6D1A2D" },
  ]),
];

function sameTheme(a: VenueTheme, b: VenueTheme): boolean {
  return (
    a.bg === b.bg && a.surface === b.surface && a.ink === b.ink &&
    a.muted === b.muted && a.gold === b.gold && a.goldDeep === b.goldDeep &&
    a.burgundy === b.burgundy
  );
}

/** Reverse-match a stored theme override to its named look (the
 * Settings picker R2-3 builds on this instead of JSON-matching
 * hall themes). Null = a custom/unknown theme, honestly unnamed. */
export function invitationLookForTheme(
  theme: VenueTheme | null | undefined,
): InvitationLook | null {
  if (!theme) return null;
  return (
    INVITATION_LOOKS.find(
      (l) => sameTheme(l.theme, theme) || l.legacyThemes.some((t) => sameTheme(t, theme)),
    ) ?? null
  );
}
