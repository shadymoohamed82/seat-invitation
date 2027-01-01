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
 * Plain anchors, not next/link: public destinations are
 * server pages; the link client chunk cost every public
 * route ~3.3kB gzip for prefetch nobody asked for (pricing
 * margin was 0.3kB). Anchors work with no JS at all.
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
      <ArchMark className="h-6 w-6 shrink-0 sm:h-7 sm:w-7" />
      <span className="hidden whitespace-nowrap text-[0.82rem] min-[641px]:inline sm:text-[0.88rem]">{dict.brand}</span>
    </>
  );
  return (
    <>
    {/* Inline nowrap: globals header.flex{flex-wrap:wrap} at
        <=400px is unlayered and beats Tailwind flex-nowrap —
        landing header wrapped to 3 rows on a phone. */}
    <header data-public-header style={{ flexWrap: "nowrap" }} className="flex flex-nowrap items-center justify-between gap-1 sm:gap-3">
      {brandHome ? (
        <a
          href={localizedHref("/", lang)}
          aria-label={dict.brand}
          style={{ minWidth: 24, flex: "none" }}
          className="public-header-brand flex min-h-11 min-w-6 shrink-0 items-center justify-center gap-2 font-bold"
        >
          {brand}
        </a>
      ) : (
        <p style={{ minWidth: 24, flex: "none" }} className="flex min-h-11 min-w-6 shrink-0 items-center justify-center gap-2 font-bold">{brand}</p>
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
        data-public-nav
        className="flex min-w-0 items-center gap-0 sm:gap-1"
      >
        {nav.map((item) => (
          <a
            key={item.href}
            href={localizedHref(item.href, lang)}
            aria-current={item.href === currentPath ? "page" : undefined}
            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1 text-[0.7rem] tracking-tight font-bold min-[641px]:px-3 min-[641px]:text-[0.92rem] ${
              item.href === currentPath
                ? "font-extrabold underline underline-offset-[5px]"
                : ""
            }`}
          >
            {item.label}
          </a>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <a
          href={localizedHref("/home", lang)}
          data-public-signin
          className="public-header-signin inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-1 text-[0.7rem] font-bold min-[641px]:px-3 min-[641px]:text-sm"
        >
          {dict.landingHostSignIn}
        </a>
        {/* Product41: theme was hidden below 641px — the icon a
            phone visitor could never see or tap. Always visible. */}
        <span className="public-header-theme contents"><ThemeToggle /></span>
        <span className="public-header-lang contents"><LanguageToggle /></span>
      </div>
    </header>
    </>
  );
}
