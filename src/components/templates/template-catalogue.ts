/**
 * The ONE public template catalogue (Coherence36 Lane A).
 *
 * Shady 2026-12-31: invitations scattered in different places and
 * forms. Root cause: every public surface kept its own slice of
 * the truth — the landing hand-built a fake mini-invitation with
 * its own date/venue/countdown, the gallery card hand-assembled
 * another depiction, solutions showed photo bands, and the
 * starter-name / photo / world-line maps were copied per file.
 *
 * This module is the single join: launch/persona keys come from
 * reimagine (galleryKeysForPersona), the world (palette, layout,
 * type voice, sample date/venue) from occasion-worlds, the sample
 * identity from template-sample, the starter name key from the
 * picker helpers. Landing, gallery, solutions, Egypt occasions
 * and the sample entry all consume entries from here and depict
 * them through TemplateWorldPreview — one catalogue, one form,
 * preview = the world the guest opens. Study-never-copy note:
 * Paperless Post category → design detail → customize and
 * Partiful's full-bleed actual-design tiles both keep one design
 * object behind every depiction; this is that object for us.
 */
import type { Dict, Lang } from "@/lib/i18n-core";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import { starterNameKey } from "@/components/template-picker-helpers";
import {
  occasionWorld,
  type OccasionWorld,
  type WorldKey,
} from "@/lib/shared/occasion-worlds";
import { localizedHref } from "@/lib/shared/public-lang";
import {
  galleryKeysForPersona,
  MASTERPIECE_KEYS,
  type GalleryPersona,
} from "@/lib/shared/reimagine";
import {
  sampleForKey,
  sampleHref,
  type SampleKey,
} from "@/lib/shared/template-sample";
import type { BuiltinTemplateKey } from "@/lib/shared/template-types";

export interface TemplateCatalogueEntry {
  key: SampleKey;
  /** Starter whose snapshot drives the sample journey. */
  starterKey: Exclude<SampleKey, "halls">;
  world: OccasionWorld;
  /** Localized occasion name ("Wedding" / «فرح»); halls has no starter. */
  starterNameKey: keyof Dict | null;
  /** The sample's own fictional names, same on every surface. */
  sampleNameKey: keyof Dict;
  photo: AtmospherePersona;
  /** One emotional line per launch world, in its own register. */
  worldLine: { en: string; ar: string } | null;
  launch: boolean;
}

/**
 * One emotional line per launch world (design transformation
 * 2026-12-22): each world speaks in its own register, recognisable
 * before the shape is even read. Local copy, one language rendered
 * (purity by construction). Moved here from TemplateLiveCard —
 * the catalogue owns it, surfaces only render it.
 */
const WORLD_LINE: Partial<Record<SampleKey, { en: string; ar: string }>> = {
  wedding: {
    en: "The seal, your names, the night itself.",
    ar: "الختم، وأسمائكم، والليلة نفسها.",
  },
  engagement: {
    en: "The first yes, told gently.",
    ar: "أول أيوه، بتتقال على مهلها.",
  },
  birthday: {
    en: "A poster for the one you love.",
    ar: "بوستر للي بتحبه، بصوت عالي وفرحة.",
  },
  graduation: {
    en: "The proud news, set like a certificate.",
    ar: "الخبر الحلو، مكتوب زي الشهادة.",
  },
};

const PHOTO_FOR: Record<SampleKey, AtmospherePersona> = {
  wedding: "weddings",
  "annual-dinner": "companies",
  "standing-reception": "halls",
  conference: "conferences",
  engagement: "engagement",
  "katb-kitab": "katb-kitab",
  henna: "henna",
  birthday: "birthday",
  graduation: "graduation",
  "baby-shower": "baby-shower",
  halls: "halls",
};

function entryFor(key: SampleKey): TemplateCatalogueEntry {
  const sample = sampleForKey(key)!;
  return {
    key,
    starterKey: sample.starterKey,
    world: occasionWorld(key as WorldKey)!,
    starterNameKey:
      key === "halls"
        ? null
        : starterNameKey(key as BuiltinTemplateKey),
    sampleNameKey: sample.nameKey,
    photo: PHOTO_FOR[key],
    worldLine: WORLD_LINE[key] ?? null,
    launch: (MASTERPIECE_KEYS as readonly string[]).includes(key),
  };
}

const ENTRIES = new Map<SampleKey, TemplateCatalogueEntry>();

export function catalogueEntry(
  key: string | null | undefined,
): TemplateCatalogueEntry | null {
  if (!key || !sampleForKey(key)) return null;
  const sampleKey = key as SampleKey;
  let entry = ENTRIES.get(sampleKey);
  if (!entry) {
    entry = entryFor(sampleKey);
    ENTRIES.set(sampleKey, entry);
  }
  return entry;
}

/** The launch-4 invitation worlds, in gallery order. */
export function launchCatalogue(): TemplateCatalogueEntry[] {
  return MASTERPIECE_KEYS.map((key) => catalogueEntry(key)!);
}

/** What a persona door may show — persona soup impossible here. */
export function catalogueForPersona(
  persona: GalleryPersona | null,
): TemplateCatalogueEntry[] {
  return galleryKeysForPersona(persona).map(
    (key) => catalogueEntry(key)!,
  );
}

/**
 * The sample entry, language in the URL. Before Coherence36 the
 * sample path was not a public path, so /en/templates/sample/…
 * 404'd and every link passed through unlocalized — a shared
 * sample opened in the recipient's cookie language, not the
 * sender's. public-lang now lists the sample paths; this is the
 * one way surfaces link to them.
 */
export function sampleHrefFor(key: SampleKey, lang: Lang): string {
  return localizedHref(sampleHref(key), lang);
}

/** Start with this world: studio for launch occasions, the
 *  organizer create picker for professional starters. A chosen
 *  wedding world rides as ?design= so studio opens in the world
 *  the couple picked in the catalogue, not a default they never
 *  saw (Efficiency37 defect 2). */
export function startHrefFor(
  entry: TemplateCatalogueEntry,
  lang: Lang,
  designId?: string,
): string {
  return entry.launch
    ? localizedHref(
        `/studio?occasion=${encodeURIComponent(entry.key)}${designId ? `&design=${encodeURIComponent(designId)}` : ""}`,
        lang,
      )
    : localizedHref(
        `/events/new?template=${encodeURIComponent(`builtin-${entry.starterKey}`)}`,
        lang,
      );
}
