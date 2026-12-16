import Link from "next/link";
import { Building2, Heart, Home, Landmark, Presentation } from "lucide-react";
import type { Dict } from "@/lib/i18n-core";

/**
 * Slice I — organizer front-and-centre (Shady 2026-12-15
 * 13:00-13:01 EET: "Organizer WHERE?"). The organizer world was
 * a quiet footer link ("Host sign-in") under the demo. Now:
 * a top nav whose one gold action is the organizer home, the
 * core four as quiet links beside it, and a band under the
 * persona doors naming the whole business journey — clients,
 * calendar, halls, team, repeat nights — each tile one tap
 * into its section of the account home.
 *
 * Waheed checks: emotion before features (the band speaks of
 * "your nights", not modules), 60-30-10 (calm chrome ground,
 * ink type, gold only on the one next step), one distinct
 * element (the numbered journey tiles), one next step (gold
 * organizer home), choice diet (five tiles, core four in nav,
 * quiet occasions collapsed elsewhere). Persona worlds stay
 * unmixed: tiles link into the organizer's own home, never
 * into a guest surface. Team links to the home anchor, not
 * /team — that route is flag-gated and 404s while off; the
 * anchor is the honest door. No price/lock copy.
 */

const NAV_CORE = [
  { href: "/templates?persona=weddings", titleKey: "personaWeddingsTitle", Icon: Heart },
  { href: "/templates?persona=companies", titleKey: "personaCompaniesTitle", Icon: Building2 },
  { href: "/templates?persona=conferences", titleKey: "personaConferencesTitle", Icon: Presentation },
  { href: "/templates?persona=halls", titleKey: "personaHallsTitle", Icon: Landmark },
] as const;

export function OrganizerNav({ dict }: { dict: Dict }) {
  return (
    <nav
      aria-label={dict.navOrganizerHome}
      data-organizer-nav
      className="landing-nav"
    >
      {/* The landing's ONE gold primary CTA (clarity3 slice A):
          organizer home, icon + label; persona doors stay quiet. */}
      <Link
        href="/home"
        data-landing-primary
        className="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold tracking-wide"
      >
        <Home className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span>{dict.navOrganizerHome}</span>
      </Link>
      {NAV_CORE.map(({ href, titleKey, Icon }) => (
        <Link key={href} href={href} className="wayfinding-link text-sm font-semibold">
          <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict[titleKey]}</span>
        </Link>
      ))}
    </nav>
  );
}

const TILES: { href: string; titleKey: keyof Dict; whatKey: keyof Dict }[] = [
  { href: "/home#clients", titleKey: "organizerTileClients", whatKey: "organizerTileClientsWhat" },
  { href: "/home#calendar", titleKey: "organizerTileCalendar", whatKey: "organizerTileCalendarWhat" },
  { href: "/home#my-halls", titleKey: "organizerTileHalls", whatKey: "organizerTileHallsWhat" },
  { href: "/home#team", titleKey: "organizerTileTeam", whatKey: "organizerTileTeamWhat" },
  { href: "/home#repeat", titleKey: "organizerTileRepeat", whatKey: "organizerTileRepeatWhat" },
];

export function OrganizerBand({ dict, cta = "gold" }: { dict: Dict; cta?: "gold" | "quiet" }) {
  return (
    <section aria-label={dict.organizerBandTitle} data-organizer-band className="mt-16 sm:mt-20">
      <div className="text-center">
        <p className="eyebrow eyebrow-gold">{dict.organizerBandEyebrow}</p>
        <h2 className="section-title mt-3">{dict.organizerBandTitle}</h2>
        <p className="lede mx-auto mt-3 max-w-xl">{dict.organizerBandWhat}</p>
      </div>
      <ol className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TILES.map((tile, i) => (
          <li key={tile.href}>
            <Link
              href={tile.href}
              className="chrome-card block h-full p-4 transition hover:-translate-y-0.5"
            >
              <span
                aria-hidden="true"
                className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold"
                style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-accent-strong)" }}
              >
                {i + 1}
              </span>
              <span className="mt-3 block text-sm font-bold">{dict[tile.titleKey]}</span>
              <span className="chrome-ink-2 mt-1 block text-sm leading-relaxed">
                {dict[tile.whatKey]}
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-center">
        <Link
          href="/home"
          className={cta === "gold"
            ? "btn-gold inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold tracking-wide"
            : "landing-secondary-cta"}
        >
          <Home className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{dict.organizerBandCta}</span>
        </Link>
      </p>
    </section>
  );
}
