/**
 * WhatsApp share card — pure model (Design42, hall doc §3.5 S4).
 * Exactly the card a guest sees in chat when the host sends the
 * link themselves: the SAME sharePreview builder the general
 * link's OG metadata uses (one source, never a studio-only
 * mock), the same /og-seal.png image, the event name as title.
 *
 * Honest to publish data: a Studio publish creates no venue
 * (confirmation-only, place lives inside the invitation), so
 * the real OG description is the formatted date alone — the
 * preview never promises a place the card will not carry.
 * No date yet → no invented description; the surface says the
 * date will appear there. Nothing here sends anything.
 */
import { sharePreview } from "@/lib/shared/couple-hub";
import { formatEventDate, type Lang } from "@/lib/i18n-client";

export interface StudioShareCardModel {
  title: string;
  /** Null until a real date exists — never fabricated. */
  description: string | null;
  image: "/og-seal.png";
  brand: string;
}

export function studioShareCard(input: {
  name: string;
  sampleName: string;
  /** datetime-local draft value, "" until chosen. */
  date: string;
  lang: Lang;
  brand: string;
}): StudioShareCardModel {
  const when = input.date ? new Date(input.date) : null;
  const valid = when !== null && !Number.isNaN(when.getTime());
  const { title, description } = sharePreview({
    eventName: input.name.trim() || input.sampleName,
    dateLabel: valid ? formatEventDate(when, input.lang) : "",
    venueName: null,
  });
  return {
    title,
    description: valid ? description : null,
    image: "/og-seal.png",
    brand: input.brand,
  };
}
