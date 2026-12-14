import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { starterChips, type StarterFacts } from "@/lib/shared/persona-front-door";
import { sampleForKey, sampleHref, type SampleKey } from "@/lib/shared/template-sample";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import type { AtmospherePersona } from "@/components/design/Atmosphere";

/**
 * TemplateLiveCard — the gallery as live previews, not text rows
 * (Mithaq lesson, study-never-copy): a phone-ish invitation preview
 * (persona photo, script sample name, sample badge) beside the
 * starter's real chips — derived from its snapshot, so the card
 * can never promise a hall/meal/link the starter does not carry.
 * Wedding truth: invitation + RSVP; seating stays opt-in.
 */
const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings",
  "annual-dinner": "companies",
  "standing-reception": "halls",
  conference: "conferences",
  engagement: "engagement", "katb-kitab": "katb-kitab", henna: "henna",
  birthday: "birthday", graduation: "graduation", "baby-shower": "baby-shower",
};
const OCCASION_KEYS = ["wedding", "engagement", "katb-kitab", "henna", "birthday", "graduation", "baby-shower"];

export default function TemplateLiveCard({
  starterId,
  starterName,
  snapshot,
  dict,
}: {
  starterId: string;
  starterName: string;
  snapshot: StarterFacts;
  dict: Dict;
}) {
  const key = starterId.replace("builtin-", "");
  const sample = sampleForKey(key);
  const chips = starterChips(snapshot, dict);
  return (
    <article className="template-live" data-template-live={key}>
      <Link
        href={sampleHref(key as SampleKey)}
        className="template-live-preview"
        aria-label={`${dict.gallerySeeSample}: ${starterName}`}
      >
        <span className="template-live-photo ds-grain">
          <PersonaPhoto persona={PHOTO_FOR[key] ?? "hero"} sizes="(max-width:640px) 100vw, 340px" />
        </span>
        <span className="template-live-paper">
          <span className="eyebrow">{dict.cordiallyInvited}</span>
          <span className="font-script template-live-name">
            {sample ? dict[sample.nameKey] : starterName}
          </span>
          <span className="template-live-badge">{dict.samplePreviewBadge}</span>
          <span className="template-live-steps" aria-hidden>
            {chips.map((c) => <i key={c}>{c}</i>)}
          </span>
        </span>
      </Link>
      <div className="template-live-body">
        <h2 className="door-name">{starterName}</h2>
        <ul className="chrome-ink-2 mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label={dict.galleryTitle}>
          {chips.map((chip) => <li key={chip}>{chip}</li>)}
        </ul>
        {OCCASION_KEYS.includes(key) && (
          <p className="chrome-ink-2 mt-2 text-sm">
            {dict.galleryDesignsLine}: {dict.designArchIvory} · {dict.designGardenDusk} · {dict.designQuietLine}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Link
            href={`/events/new?template=${encodeURIComponent(starterId)}`}
            className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
          >
            {dict.galleryStartWith}
          </Link>
          <Link href={sampleHref(key as SampleKey)} className="quiet-link text-sm font-semibold">
            {dict.gallerySeeSample}
          </Link>
        </div>
      </div>
    </article>
  );
}
