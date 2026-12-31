import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { worldJourney } from "@/lib/shared/world-journey";
import {
  sampleHrefFor,
  startHrefFor,
  type TemplateCatalogueEntry,
} from "./template-catalogue";
import TemplateWorldPreview from "./TemplateWorldPreview";

/**
 * TemplateLiveCard — one catalogue entry on the gallery shelf
 * (Coherence36 Lane A). The depiction is TemplateWorldPreview,
 * the same form the landing hero and solutions render, fed by
 * the same catalogue entry — never a hand-assembled miniature
 * with its own maps. Two actions only (choice diet): open the
 * real invitation as a guest (the preview itself), then start
 * with this world. Internal capability badges never reach this
 * guest-facing card; the starter's real defaults stay host-side
 * truth in the creation form.
 */
export default function TemplateLiveCard({
  entry,
  dict,
  lang,
  priority = false,
}: {
  entry: TemplateCatalogueEntry;
  dict: Dict;
  lang: Lang;
  /** First card only: its photo is the gallery LCP candidate. */
  priority?: boolean;
}) {
  const starterName = entry.starterNameKey
    ? dict[entry.starterNameKey]
    : dict[entry.sampleNameKey];
  const journey = worldJourney(entry.key, lang);
  return (
    <article
      className="template-live"
      data-template-live={entry.key}
      data-world={entry.world.layout}
    >
      {/* Heading + the world's one line lead; the invitation is
          the proof under them, never text after the card. */}
      <div className="template-live-body">
        <h2 className="door-name">{starterName}</h2>
        {entry.worldLine && (
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
            {entry.worldLine[lang]}
          </p>
        )}
      </div>
      {/* Action one of two: the invitation itself opens the real
          sample as a guest, language in the URL. */}
      <Link
        href={sampleHrefFor(entry.key, lang)}
        data-world-action="guest"
        className="block"
      >
        {/* WCAG 2.5.3: intent as sr-only prefix instead of an
            aria-label that excluded the card's visible text. */}
        <span className="sr-only">
          {`${journey.previewLabel}: ${starterName} — `}
        </span>
        <TemplateWorldPreview
          entry={entry}
          dict={dict}
          lang={lang}
          priority={priority}
          openLabel={journey.previewLabel}
        />
      </Link>
      {/* Action two: start with this world — the one next step
          under the preview. No third choice competes. */}
      <div className="template-live-body flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          href={startHrefFor(entry, lang)}
          data-world-action="start"
          className="template-start inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-bold"
          style={{ borderColor: entry.world.palette.accent }}
        >
          {dict.galleryStartWith}
          <span className="sr-only">: {starterName}</span>
        </Link>
      </div>
    </article>
  );
}
