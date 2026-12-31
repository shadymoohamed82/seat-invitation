import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/shared/public-lang";

/**
 * Christmas is a template people start from, not a wedding-only
 * poster (Shady, 2026-12-17). One quiet row under the band's /
 * ribbon's single next step: the three real seasonal occasions,
 * each landing on its own live sample — from there the sample's
 * own start action creates the event from that template.
 *
 * Waheed: choice diet holds — these are quiet text links at
 * secondary weight, never a second primary; the one distinct
 * element stays the arch/star, foil stays the ~10% hairline.
 * Honest scope: the Winter Arch design itself preselects on the
 * wedding sample (the only surface that carries a design today);
 * party and dinner start from their real templates in the same
 * season, and nothing here claims a look those samples do not
 * show. Hall, seating, meals and door stay independent opt-ins
 * on every path — nothing forced, no ghost step.
 */
export const CHRISTMAS_START_PATHS = [
  { id: "party", href: "/templates/sample/standing-reception", labelKey: "christmasParty" },
  { id: "wedding", href: "/templates/sample/wedding?design=winter-arch", labelKey: "eventTypeWedding" },
  { id: "dinner", href: "/templates/sample/annual-dinner", labelKey: "christmasDinner" },
] as const;

export default function ChristmasStartPaths({
  dict,
  lang,
  compact = false,
}: {
  dict: Dict;
  /** Sample links carry the language in the URL (Coherence36). */
  lang: Lang;
  compact?: boolean;
}) {
  return (
    <nav
      aria-label={dict.christmasStartLabel}
      data-christmas-start-paths
      className={compact ? "mt-3" : "mt-6"}
    >
      <p
        className="text-[0.72rem] font-bold uppercase tracking-[0.14em] text-[var(--xmas-foil-text)] rtl:tracking-normal"
      >
        {dict.christmasStartLabel}
      </p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {CHRISTMAS_START_PATHS.map((path) => (
          <li key={path.id}>
            <Link
              href={localizedHref(path.href, lang)}
              data-christmas-start={path.id}
              className="inline-flex min-h-11 items-center rounded-full border border-[color-mix(in_srgb,var(--foil-3)_40%,transparent)] px-4 py-2 text-sm font-semibold text-[var(--xmas-ink)] transition-colors hover:bg-[color-mix(in_srgb,var(--xmas-ink)_10%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--xmas-foil-text)]"
            >
              {dict[path.labelKey]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
