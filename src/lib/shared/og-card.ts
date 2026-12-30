/**
 * OG share card — one builder for the image a guest's chat app
 * shows and the preview the organizer sees before sending
 * (Design44 lane B). Occasion-true artwork, drawn as SVG from
 * the occasion world's own palette (occasion-worlds) and
 * rendered once to static PNGs by scripts/render-og-seal.ts —
 * WhatsApp does not render SVG previews, and no image is ever
 * generated per event. The artwork carries NO text: no event
 * name, and never a guest name (private-link privacy, D43) —
 * title/description beside it come from sharePreview.
 *
 * Wedding: gold arch + seal diamond. Engagement: plum ribbon +
 * rings. Birthday: teal candles. Graduation: navy folio.
 * Every other occasion (company, conference, custom, unknown)
 * keeps the brand seal — honest, never a borrowed world.
 *
 * Card language: a chat crawler sends no language cookie, so
 * cookie-derived metadata read English for an Arabic organizer
 * and varied by requester. The card language now derives
 * deterministically from the event name's own script — the
 * organizer's own words — so every requester and the studio
 * preview see the identical card. The date day is pinned to
 * Africa/Cairo (the beachhead's wall clock) so the server's
 * timezone can never shift it; a draft wall-clock value labels
 * its own wall date, matching the published instant a Cairo
 * organizer creates from it.
 */
import type { Lang } from "../i18n-core";
import { OCCASION_WORLDS } from "./occasion-worlds";

export type OgOccasion = "wedding" | "engagement" | "birthday" | "graduation";
export type OgMotif = "arch-seal" | "ribbon" | "candles" | "folio" | "seal";

export interface OgCard {
  occasion: OgOccasion | null;
  motif: OgMotif;
  image: string;
  ground: string;
  accent: string;
  soft: string;
  ink: string;
}

const MOTIFS: Record<OgOccasion, OgMotif> = {
  wedding: "arch-seal",
  engagement: "ribbon",
  birthday: "candles",
  graduation: "folio",
};

export function isOgOccasion(
  eventType: string | null | undefined,
): eventType is OgOccasion {
  return eventType != null && eventType in MOTIFS;
}

export function ogCardForOccasion(
  eventType: string | null | undefined,
): OgCard {
  if (!isOgOccasion(eventType)) {
    return {
      occasion: null,
      motif: "seal",
      image: "/og-seal.png",
      ground: "#0B1740",
      accent: "#C8F542",
      soft: "#101D42",
      ink: "#EEF3FF",
    };
  }
  const { palette } = OCCASION_WORLDS[eventType];
  return {
    occasion: eventType,
    motif: MOTIFS[eventType],
    image: `/og-${eventType}.png`,
    // One identity field (deep night) for every share card; the
    // occasion accent lives inside it, never a second ground.
    ground: "#0B1740",
    accent: palette.accent,
    soft: "#101D42",
    ink: "#EEF3FF",
  };
}

/** Motif drawing per occasion — shapes only, centred on 1200x630. */
function motifSvg(card: OgCard): string {
  const { accent, soft } = card;
  switch (card.motif) {
    case "arch-seal":
      // The hall doorway's arch, seal diamond at its heart.
      return [
        `<path d="M450 540 V310 A150 150 0 0 1 750 310 V540" fill="${soft}" stroke="${accent}" stroke-width="6"/>`,
        `<path d="M492 540 V322 A108 108 0 0 1 708 322 V540" fill="none" stroke="${accent}" stroke-width="2" opacity="0.55"/>`,
        `<rect x="566" y="316" width="68" height="68" transform="rotate(45 600 350)" fill="none" stroke="#C9A227" stroke-width="5"/>`,
        `<rect x="586" y="336" width="28" height="28" transform="rotate(45 600 350)" fill="#C9A227"/>`,
        `<line x1="450" y1="540" x2="750" y2="540" stroke="${accent}" stroke-width="6"/>`,
      ].join("");
    case "ribbon":
      // A pair of rings tied with plum ribbon tails.
      return [
        `<path d="M600 400 L430 540 L520 540 L600 455 L680 540 L770 540 Z" fill="${soft}" stroke="${accent}" stroke-width="5" stroke-linejoin="round"/>`,
        `<circle cx="552" cy="290" r="78" fill="none" stroke="${accent}" stroke-width="9"/>`,
        `<circle cx="648" cy="290" r="78" fill="none" stroke="${accent}" stroke-width="9" opacity="0.65"/>`,
        `<rect x="572" y="372" width="56" height="56" transform="rotate(45 600 400)" fill="${accent}"/>`,
        `<rect x="586" y="180" width="28" height="28" transform="rotate(45 600 194)" fill="${accent}"/>`,
      ].join("");
    case "candles":
      // Three teal candles, flames lit — party, not ceremony.
      return [480, 600, 720]
        .map((x, i) => {
          const top = [330, 270, 330][i];
          const h = 540 - top;
          return [
            `<ellipse cx="${x}" cy="${top - 42}" rx="17" ry="30" fill="#E8833A"/>`,
            `<rect x="${x - 4}" y="${top - 16}" width="8" height="18" fill="${card.ink}"/>`,
            `<rect x="${x - 34}" y="${top}" width="68" height="${h}" rx="10" fill="${i === 1 ? accent : soft}" stroke="${accent}" stroke-width="4"/>`,
            `<line x1="${x - 34}" y1="${top + 44}" x2="${x + 34}" y2="${top + 44}" stroke="${accent}" stroke-width="4" opacity="0.6"/>`,
          ].join("");
        })
        .join("") +
        `<line x1="400" y1="540" x2="800" y2="540" stroke="${accent}" stroke-width="6"/>`;
    case "folio":
      // The certificate folio: navy frame, ruled lines, seal + tassel.
      return [
        `<rect x="400" y="120" width="400" height="420" rx="14" fill="${soft}" stroke="${accent}" stroke-width="6"/>`,
        `<rect x="432" y="152" width="336" height="356" rx="8" fill="none" stroke="${accent}" stroke-width="2" opacity="0.55"/>`,
        `<line x1="490" y1="240" x2="710" y2="240" stroke="${accent}" stroke-width="7"/>`,
        `<line x1="520" y1="292" x2="680" y2="292" stroke="${accent}" stroke-width="4" opacity="0.6"/>`,
        `<line x1="520" y1="332" x2="680" y2="332" stroke="${accent}" stroke-width="4" opacity="0.6"/>`,
        `<circle cx="600" cy="438" r="40" fill="none" stroke="${accent}" stroke-width="6"/>`,
        `<rect x="586" y="424" width="28" height="28" transform="rotate(45 600 438)" fill="${accent}"/>`,
        `<line x1="800" y1="120" x2="800" y2="250" stroke="${accent}" stroke-width="5"/>`,
        `<circle cx="800" cy="266" r="14" fill="${accent}"/>`,
      ].join("");
    default:
      return "";
  }
}

/**
 * The full 1200x630 artwork as SVG — the exact source
 * scripts/render-og-seal.ts rasterises to the PNG the crawler
 * and the studio preview both point at.
 */
export function ogCardSvg(eventType: string | null | undefined): string {
  const card = ogCardForOccasion(eventType);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" data-motif="${card.motif}">`,
    `<rect width="1200" height="630" fill="${card.ground}"/>`,
    `<rect x="36" y="36" width="1128" height="558" fill="none" stroke="${card.accent}" stroke-width="2" opacity="0.4"/>`,
    motifSvg(card),
    // Vivid seat-dot at the foot — the one action colour, every card.
    `<circle cx="600" cy="576" r="11" fill="#C8F542"/>`,
    `</svg>`,
  ].join("");
}

/**
 * Card language from the event name's dominant script. Arabic
 * letters vs Latin letters; a name with no letters (or an exact
 * tie) reads Arabic — the platform's default language. Pure and
 * deterministic: same name, same card, every requester, and the
 * studio preview computes the identical value (no hydration or
 * cookie variance anywhere in the chain).
 */
export function shareCardLang(eventName: string): Lang {
  let arabic = 0;
  let latin = 0;
  for (const ch of eventName) {
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(ch)) arabic++;
    else if (/[A-Za-z\u00C0-\u024F]/.test(ch)) latin++;
  }
  return latin > arabic ? "en" : "ar";
}

const DATE_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
};

/**
 * The card's date line. An instant (offset/Z) formats on the
 * Cairo wall clock; a bare wall-clock draft value
 * ("2027-06-18T19:00") labels its own wall date — the same day
 * the published card shows for a Cairo organizer. Invalid
 * input labels nothing ("") rather than inventing a date.
 */
export function shareDateLabel(iso: string, lang: Lang): string {
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const wall = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2})?)?$/);
  if (wall) {
    const date = new Date(
      Date.UTC(Number(wall[1]), Number(wall[2]) - 1, Number(wall[3]), 12),
    );
    return date.toLocaleDateString(locale, { ...DATE_OPTS, timeZone: "UTC" });
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(locale, {
    ...DATE_OPTS,
    timeZone: "Africa/Cairo",
  });
}
