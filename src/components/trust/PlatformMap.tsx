/**
 * The platform map, shown to people (help page first). Three plain
 * groups named by who you are — never our internal words for them.
 * Waheed: one distinct element (the "who are you?" question), one
 * next step per destination, choice diet (only listed destinations;
 * deep pages are reached from inside, not from a wall of links).
 * Every tap target is at least 44px; each group is a labelled nav
 * landmark so "where can I go" is answerable by screen reader too.
 */
import Link from "next/link";
import { PLATFORM_MAP } from "@/lib/platform-map";
import type { Lang } from "@/lib/i18n-core";

const TITLE = {
  en: "Who are you? Start from your place",
  ar: "انت مين؟ ابدأ من مكانك",
} as const;

export function PlatformMap({ lang }: { lang: Lang }) {
  const ar = lang === "ar";
  return (
    <section className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
      <h2 className="chrome-title text-2xl">{ar ? TITLE.ar : TITLE.en}</h2>
      <div className="mt-5 space-y-7">
        {PLATFORM_MAP.map((door) => (
          <nav key={door.id} aria-label={ar ? door.ar : door.en}>
            <h3 className="text-base font-bold">{ar ? door.ar : door.en}</h3>
            <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
              {ar ? door.whatAr : door.whatEn}
            </p>
            <ul className="mt-3 space-y-1">
              {door.destinations
                .filter((d) => d.listed && d.href)
                .map((d) => (
                  <li key={d.route}>
                    <Link
                      href={d.href as string}
                      className="flex min-h-11 flex-col justify-center rounded-xl px-3 py-2 hover:underline"
                    >
                      <span className="text-sm font-semibold">
                        {ar ? d.ar : d.en}
                      </span>
                      <span className="chrome-ink-2 text-sm leading-relaxed">
                        {ar ? d.whatAr : d.whatEn}
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
        ))}
      </div>
    </section>
  );
}
