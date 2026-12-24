/**
 * WhatsApp share card — pure model (Design42, hall doc §3.5 S4;
 * Design44 lane B occasion image + deterministic card language).
 * Exactly the card a guest sees in chat when the host sends the
 * link themselves: the SAME sharePreview builder the general
 * link's OG metadata uses (one source, never a studio-only
 * mock), the occasion's own OG image (ogCardForOccasion — the
 * same asset the crawler fetches), the event name as title.
 *
 * Card language is the crawler's, not the editor UI's: it
 * derives from the event name's own script (shareCardLang), so
 * an Arabic organizer previewing in English still sees the
 * Arabic date their guests' chat will show — preview == real
 * card, deterministic for every requester.
 *
 * Honest to publish data: a Studio publish creates no venue
 * (confirmation-only, place lives inside the invitation), so
 * the real OG description is the formatted date alone — the
 * preview never promises a place the card will not carry.
 * No date yet → no invented description; the surface says the
 * date will appear there. Nothing here sends anything.
 */
import { sharePreview } from "@/lib/shared/couple-hub";
import {
  ogCardForOccasion,
  shareCardLang,
  shareDateLabel,
} from "@/lib/shared/og-card";
import type { Lang } from "@/lib/i18n-client";

export interface StudioShareCardModel {
  title: string;
  /** Null until a real date exists — never fabricated. */
  description: string | null;
  /** The occasion's OG asset, exactly what the crawler fetches. */
  image: string;
  brand: string;
}

export function studioShareCard(input: {
  name: string;
  sampleName: string;
  /** datetime-local draft value, "" until chosen. */
  date: string;
  /** Editor UI language — kept for callers; the CARD language
   *  derives from the name script (see header), so the preview
   *  cannot drift from the crawler card. */
  lang: Lang;
  brand: string;
  /** Launch occasion; absent/other keeps the brand seal. */
  occasion?: string | null;
}): StudioShareCardModel {
  const title = input.name.trim() || input.sampleName;
  const dateLabel = input.date
    ? shareDateLabel(input.date, shareCardLang(title))
    : "";
  const { description } = sharePreview({
    eventName: title,
    dateLabel,
    venueName: null,
  });
  return {
    title,
    description: dateLabel ? description : null,
    image: ogCardForOccasion(input.occasion).image,
    brand: input.brand,
  };
}
