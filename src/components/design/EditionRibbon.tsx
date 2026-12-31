import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/shared/public-lang";
import { winterEditionInSeason } from "@/lib/shared/edition-season";
import ChristmasStartPaths from "./ChristmasStartPaths";

/**
 * Christmas Edition, one system everywhere (identity unification).
 *
 * The edition is not a landing-only campaign and not a guest-only
 * theme: it is the same Arch & Night identity dressed for winter —
 * deep evergreen ground, ivory type, champagne-foil hairline, the
 * hanging star — appearing at the same quiet weight on every
 * surface: landing (full band, ChristmasEdition), organizer home
 * and templates gallery (this ribbon), editor (edition badge on
 * the Winter Arch card), guest ceremony (evergreen theme), door
 * (EditionMark only — operations stay clean, no CTA, no mascot).
 *
 * Waheed gate: emotion first (star + candlelit ground before any
 * mechanics), measured 60-30-10 (evergreen / ivory / foil
 * hairline), one distinct element (the star), one next step (see
 * the winter invitation). Nothing forced: the ribbon is an
 * invitation to look, never a workflow step or a ghost.
 */

function Star() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="edition-star">
      <path
        d="M12 1c.9 6.8 4.2 10.1 11 11-6.8.9-10.1 4.2-11 11-.9-6.8-4.2-10.1-11-11C7.8 11.1 11.1 7.8 12 1Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Quiet edition mark for operational surfaces (door): star +
 *  eyebrow between foil hairlines. No link, no mascot, no noise. */
export function EditionMark({ dict }: { dict: Dict }) {
  // Seasonal like every other edition surface: the door must not
  // wear Christmas in July (this mark previously rendered all year).
  if (!winterEditionInSeason()) return null;
  return (
    <p className="edition-mark" aria-label={dict.christmasEyebrow}>
      <span className="edition-mark-line" aria-hidden="true" />
      <Star />
      <span>{dict.christmasEyebrow}</span>
      <span className="edition-mark-line" aria-hidden="true" />
    </p>
  );
}

/** Compact edition ribbon for organizer home + templates: the
 *  landing band's little sister — same ground, same star, one CTA
 *  to the winter invitation sample. */
export default function EditionRibbon({ dict, lang }: { dict: Dict; lang: Lang }) {
  if (!winterEditionInSeason()) return null;
  return (
    <section className="edition-ribbon" aria-label={dict.christmasEyebrow}>
      <div className="edition-ribbon-copy">
        <p className="edition-ribbon-eyebrow">
          <Star />
          <span>{dict.christmasEyebrow}</span>
        </p>
        <p className="edition-ribbon-title">{dict.christmasTitle}</p>
        <p className="edition-ribbon-note">{dict.christmasNote}</p>
        <ChristmasStartPaths dict={dict} lang={lang} compact />
      </div>
      <Link
        href={localizedHref("/templates/sample/wedding?design=winter-arch", lang)}
        className="edition-ribbon-cta"
      >
        {dict.christmasCta}
      </Link>
    </section>
  );
}
