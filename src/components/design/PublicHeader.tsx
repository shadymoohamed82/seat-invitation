import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import { localizedHref } from "@/lib/shared/public-lang";
import ArchMark from "./ArchMark";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/shared/ThemeToggle";

/** Landmark names name the job, not a destination (Identity34):
    header nav, footer nav and breadcrumbs must be tellable apart
    in a screen-reader landmark list. Local copy, EN/AR purity. */
const NAV_COPY = {
  en: { explore: "Explore" },
  ar: { explore: "استكشف" },
} as const;

/**
 * Detail30 Lane A — the ONE public header (landing, templates,
 * pricing, solutions worlds). Before: three near-identical
 * copies plus a host masthead with orphaned absolute toggles on
 * solutions, so a stranger crossing pages met three different
 * tops and solutions had no brand-home or sign-in at all.
 * Brand home + sign-in + language + theme, 44px targets:
 * theme has ONE placement (this header) on every public page,
 * so light/dark is always reachable; guest/door stay landing
 * footer utilities — never entrances (choice diet).
 */
export default function PublicHeader({
  dict,
  lang,
  brandHome = true,
  nav,
}: {
  dict: Dict;
  lang: Lang;
  /** Landing is home: brand is identity, not a self-link. */
  brandHome?: boolean;
  /** Design32: worlds nav on the celebration scene only —
   * other public pages keep the quiet brand/sign-in top. */
  nav?: readonly { href: string; label: string; current?: boolean }[];
}) {
  const brand = (
    <>
      <ArchMark className="h-7 w-7 shrink-0" />
      <span className="truncate">{dict.brand}</span>
    </>
  );
  return (
    <header data-public-header className="flex flex-wrap items-center justify-between gap-3">
      {brandHome ? (
        <Link
          href={localizedHref("/", lang)}
          className="public-header-brand flex min-h-11 min-w-0 items-center gap-2 font-bold"
        >
          {brand}
        </Link>
      ) : (
        <p className="flex min-h-11 min-w-0 items-center gap-2 font-bold">{brand}</p>
      )}
      {nav ? (
        <nav aria-label={NAV_COPY[lang].explore} className="scene-nav">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={item.current ? "is-current" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Link
          href={localizedHref("/home", lang)}
          data-public-signin
          className="public-header-signin inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold"
        >
          {dict.landingHostSignIn}
        </Link>
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </header>
  );
}
