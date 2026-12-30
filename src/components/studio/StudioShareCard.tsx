"use client";

/**
 * WhatsApp share-card preview (Design42, hall doc §3.5 S4) —
 * exactly the card guests see in chat when the host sends the
 * link themselves: seal image, event name, date line, brand
 * host line. Built by sharePreview through studioShareCard —
 * the same builder the published link's OG metadata uses, so
 * this preview cannot drift from the real card. There is no
 * send button here and nothing is ever sent for the host; the
 * one next step stays Publish, then their own WhatsApp tap.
 */
import { useLang } from "@/components/LanguageProvider";
import { studioShareCard } from "./share-card";

export default function StudioShareCard({
  name,
  sampleName,
  date,
  linkMode = "general",
  occasion,
}: {
  name: string;
  sampleName: string;
  /** datetime-local draft value (or the published event date). */
  date: string;
  /** Private: each guest's own link carries this same card and
   *  their name is never on it — the caption says so plainly. */
  linkMode?: "general" | "private";
  /** Design44: the occasion's own OG image — the exact asset the
   *  crawler fetches for this link. Absent keeps the brand seal. */
  occasion?: string | null;
}) {
  const { dict, lang } = useLang();
  const card = studioShareCard({
    name,
    sampleName,
    date,
    lang,
    brand: dict.brand,
    occasion,
  });
  return (
    <figure aria-label={dict.studioShareCardTitle} data-studio-share-card>
      <figcaption>
        <span className="eyebrow">{dict.studioShareCardTitle}</span>
        <span className="chrome-ink-2 mt-1 block text-sm leading-relaxed">
          {linkMode === "private"
            ? dict.studioShareCardPrivateWhat
            : dict.studioShareCardWhat}
        </span>
      </figcaption>
      {/* Chat-card proportions: image band, title, description,
          host line — the shape WhatsApp renders, calm and still. */}
      <div className="mt-3 max-w-sm overflow-hidden rounded-2xl border bg-white shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- the exact OG asset guests' chats fetch */}
        <img
          src={card.image}
          alt=""
          width={1200}
          height={630}
          className="aspect-[1200/630] w-full object-cover"
        />
        <div className="px-4 py-3 text-start text-[#1B2A44]">
          <p className="break-words font-semibold leading-snug" dir="auto">
            <bdi>{card.title}</bdi>
          </p>
          <p className="mt-0.5 text-sm leading-relaxed opacity-70" dir="auto">
            {card.description ?? dict.studioShareCardDateHint}
          </p>
          <p className="mt-1 text-xs opacity-70" dir="ltr">
            {card.brand}
          </p>
        </div>
      </div>
    </figure>
  );
}
