/**
 * World entry — pure leaf (client-safe).
 *
 * Slice B (worlds specialized): entering a world must be
 * unmistakable before a word of the invitation is read. The
 * sample page used to speak one generic dialect to every
 * world — "see it as your guests will / make it yours, your
 * names and photos / share one link" — which is the couple's
 * journey pasted onto conferences (attendees, a link each),
 * companies (a link for each guest, a card at the door) and
 * hall owners (no link to share; their next step is their
 * halls, not a company-dinner template). Specialist platforms
 * never do this: a wedding tool says couple/guests/reply, a
 * conference tool says organizer/attendees/agenda, a venue
 * tool says owner/client night (study, never copy). Waheed
 * gate: one distinct element (the world's own name in the
 * eyebrow), one next step (the world's own start), plain
 * words for who it is for and what happens next.
 *
 * Copy is composed from EXISTING dict keys only — each key
 * already lives in its own world, so EN/AR purity holds by
 * construction and no dictionary edit can drift the worlds
 * apart. Presentation/vocabulary only: capability still
 * branches on data, never on this label.
 */
import type { Dict } from "../i18n-core";
import type { PersonaId } from "./persona-front-door";
import type { SampleKey } from "./template-sample";

export interface WorldEntry {
  key: SampleKey;
  /** Persona door this world belongs to; null = occasions shelf. */
  persona: PersonaId | null;
  /** The world's own name (eyebrow beside "Live sample"). */
  nameKey: keyof Dict;
  /** Plain words: who this is for + what happens. */
  whoKey: keyof Dict;
  /** Three numbered steps in this world's own words. */
  journeyKeys: readonly [keyof Dict, keyof Dict, keyof Dict];
  /** Back to this world's door — never dumped in the all-gallery. */
  backHref: string;
  backKey: keyof Dict;
  /** The one gold next step's label. */
  startKey: keyof Dict;
  /** Household party count belongs to family worlds only —
   *  a conference attendee replies for one person. */
  householdParty: boolean;
  /** "Joyfully attending" is family vocabulary; professional
   *  worlds confirm attendance in plain words. */
  joyfulReply: boolean;
}

const COUPLE_JOURNEY = [
  "sampleJourneySee",
  "sampleJourneyMake",
  "sampleJourneyShare",
] as const;

const ENTRIES: Record<SampleKey, WorldEntry> = {
  wedding: {
    key: "wedding", persona: "weddings",
    nameKey: "personaWeddingsTitle", whoKey: "personaWeddingsWhat",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates?persona=weddings", backKey: "personaWeddingsTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  engagement: {
    key: "engagement", persona: "weddings",
    nameKey: "starterEngagementName", whoKey: "starterEngagementDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates?persona=weddings", backKey: "personaWeddingsTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  "katb-kitab": {
    key: "katb-kitab", persona: "weddings",
    nameKey: "starterKatbKitabName", whoKey: "starterKatbKitabDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates?persona=weddings", backKey: "personaWeddingsTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  henna: {
    key: "henna", persona: "weddings",
    nameKey: "starterHennaName", whoKey: "starterHennaDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates?persona=weddings", backKey: "personaWeddingsTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  birthday: {
    key: "birthday", persona: null,
    nameKey: "starterBirthdayName", whoKey: "starterBirthdayDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates", backKey: "galleryTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  graduation: {
    key: "graduation", persona: null,
    nameKey: "starterGraduationName", whoKey: "starterGraduationDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates", backKey: "galleryTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  "baby-shower": {
    key: "baby-shower", persona: null,
    nameKey: "starterBabyShowerName", whoKey: "starterBabyShowerDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates", backKey: "galleryTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  "standing-reception": {
    // Its own night, not a hall owner's library: the back door
    // is the gallery, where its card actually lives.
    key: "standing-reception", persona: null,
    nameKey: "starterStandingReceptionName", whoKey: "starterStandingReceptionDesc",
    journeyKeys: COUPLE_JOURNEY,
    backHref: "/templates", backKey: "galleryTitle",
    startKey: "samplePreviewStartReal", householdParty: true, joyfulReply: true,
  },
  "annual-dinner": {
    key: "annual-dinner", persona: "companies",
    nameKey: "personaCompaniesTitle", whoKey: "personaCompaniesWhat",
    // Private links + card at the door — never "share one link".
    journeyKeys: ["sampleJourneySee", "chipPrivateLinks", "chipQrDoor"],
    backHref: "/templates?persona=companies", backKey: "personaCompaniesTitle",
    startKey: "samplePreviewStartReal", householdParty: false, joyfulReply: false,
  },
  conference: {
    key: "conference", persona: "conferences",
    nameKey: "personaConferencesTitle", whoKey: "personaConferencesWhat",
    journeyKeys: ["confWorldRow1Title", "confWorldRow2Title", "confWorldRow3Title"],
    backHref: "/templates?persona=conferences", backKey: "personaConferencesTitle",
    startKey: "samplePreviewStartReal", householdParty: false, joyfulReply: false,
  },
  halls: {
    key: "halls", persona: "halls",
    nameKey: "personaHallsTitle", whoKey: "personaHallsWhat",
    journeyKeys: ["hallWorldRow1Title", "hallWorldRow2Title", "hallWorldRow3Title"],
    backHref: "/templates?persona=halls", backKey: "personaHallsTitle",
    // A hall owner's next step is their own halls — never a
    // company-dinner template wearing their world's name.
    startKey: "galleryHallsAction", householdParty: false, joyfulReply: false,
  },
};

export function worldEntry(key: SampleKey): WorldEntry {
  return ENTRIES[key];
}

/** The one next step out of a sample, in that world's terms. */
export function worldStartHref(entry: WorldEntry, starterId: string): string {
  if (entry.key === "halls") return "/home#my-halls";
  return `/events/new?template=${encodeURIComponent(starterId)}`;
}
