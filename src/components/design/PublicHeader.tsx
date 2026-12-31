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
  en: {
    explore: "Explore",
    templates: "Templates",
    solutions: "Solutions",
    pricing: "Pricing",
  },
  ar: {
    explore: "استكشف",
    templates: "القوالب",
    solutions: "الحلول",
    pricing: "الأسعار",
  },
} as const;

/**
 * The ONE public header (Coherence36 Lane A). Before: the landing
 * carried a five-world nav that scrolled Halls/Pricing off a
 * 390px screen, and every other public page had no nav at all —
 * a stranger crossing pages met two different tops and could not
 * tell where they were. Now one grammar everywhere: brand home,
 * the same three destinations (templates / solutions / pricing,
 * current marked), sign-in, theme, language — 44px targets,
 * theme in this one placement on every public page. Persona
 * worlds live one tap away on /solutions and in the landing
 * entrances; guest/door stay landing footer utilities, never
 * entrances (choice diet, Waheed: one next step per screen).
 */
export default function PublicHeader({
  dict,
  lang,
  brandHome = true,
  currentPath,
}: {
  dict: Dict;
  lang: Lang;
  /** Landing is home: brand is identity, not a self-link. */
  brandHome?: boolean;
  /** e.g. "/templates": that destination is marked current. */
  currentPath?: string;
}) {
  const copy = NAV_COPY[lang];
  const nav = [
    { href: "/templates", label: copy.templates },
    { href: "/solutions", label: copy.solutions },
    { href: "/pricing", label: copy.pricing },
  ];
  const brand = (
    <>
      <ArchMark className="h-7 w-7 shrink-0" />
      <span className="hidden truncate min-[480px]:inline">{dict.brand}</span>
    </>
  );
  return (
    <header data-public-header className="flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
      {brandHome ? (
        <Link
          href={localizedHref("/", lang)}
          aria-label={dict.brand}
          className="public-header-brand flex min-h-11 min-w-0 items-center gap-2 font-bold"
        >
          {brand}
        </Link>
      ) : (
        <p className="flex min-h-11 min-w-0 items-center gap-2 font-bold">{brand}</p>
      )}
      <nav aria-label={copy.explore} className="scene-nav hidden min-w-0 overflow-x-auto min-[561px]:flex">
        {nav.map((item) => (
          <Link
            key={item.href}
            href={localizedHref(item.href, lang)}
            aria-current={item.href === currentPath ? "page" : undefined}
            className={item.href === currentPath ? "is-current" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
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
