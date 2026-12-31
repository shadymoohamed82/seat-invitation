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
    // Rebuild38: Solutions named our filing cabinet, not the
    // visitor's question. The page answers "who is this for?" —
    // the label now says so (route unchanged for search).
    solutions: "Who it's for",
    pricing: "Pricing",
  },
  ar: {
    explore: "استكشف",
    templates: "القوالب",
    solutions: "لمين؟",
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
      <span className="whitespace-nowrap text-[0.82rem] sm:text-[0.88rem]">{dict.brand}</span>
    </>
  );
  return (
    <>
    {/* Inline nowrap: globals header.flex{flex-wrap:wrap} at
        <=400px is unlayered and beats Tailwind flex-nowrap —
        landing header wrapped to 3 rows on a phone. */}
    <header data-public-header style={{ flexWrap: "nowrap" }} className="flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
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
      {/* Rebuild38 root cause, screenshot-caught: unlayered
          globals .scene-nav{display:flex} beat Tailwind's
          layered hidden, so the desktop nav showed on phones
          beside the mobile row. The desktop nav now carries
          no globals class — Tailwind only, one nav per
          breakpoint, current underlined. Globals untouched
          (shared); .scene-nav rules are now unused here. */}
      <nav
        aria-label={copy.explore}
        data-public-nav-desktop
        className="hidden min-w-0 items-center gap-1 overflow-x-auto min-[561px]:flex"
      >
        {nav.map((item) => (
          <Link
            key={item.href}
            href={localizedHref(item.href, lang)}
            aria-current={item.href === currentPath ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full px-3 text-[0.92rem] font-bold ${
              item.href === currentPath
                ? "font-extrabold underline underline-offset-[5px]"
                : ""
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Link
          href={localizedHref("/home", lang)}
          data-public-signin
          className="public-header-signin inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-bold"
        >
          {dict.landingHostSignIn}
        </Link>
        <span className="hidden min-[480px]:contents"><ThemeToggle /></span>
        <LanguageToggle />
      </div>
    </header>
    {/* Rebuild38: below 561px the nav used to vanish — a phone
        visitor could not reach Templates / Who it's for /
        Pricing from the top of any public page (footer only,
        after the whole page). Same three destinations, one
        thumb row, current marked. Desktop keeps the one row. */}
    <nav
      aria-label={copy.explore}
      data-public-nav-mobile
      className="mt-1 flex flex-nowrap items-center gap-1.5 min-[561px]:hidden"
    >
      {nav.map((item) => (
        <Link
          key={item.href}
          href={localizedHref(item.href, lang)}
          aria-current={item.href === currentPath ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border border-current/25 px-4 text-sm ${
            item.href === currentPath
              ? "font-extrabold underline underline-offset-4"
              : "font-semibold"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
    </>
  );
}
