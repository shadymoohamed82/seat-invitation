"use client";

/**
 * The ONE host header. `display` = landing masthead.
 * Clarity round (2026-12-16): default variant carries the shared
 * wayfinding frame — brand/home, four labelled icon destinations
 * with active state, breadcrumb on deep pages — so every organizer
 * page answers "where am I, where can I go" the same way.
 * Guest/door never mount this. Waheed: one distinct element (arch
 * brand mark), one next step (gold New event), choice diet (four
 * destinations, icons always labelled).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, Home, LayoutTemplate, Plus } from "lucide-react";
import { LanguageToggle, useLang } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import ArchMark from "@/components/design/ArchMark";
import FrameNavItem from "@/components/design/FrameNavItem";

function WayfindingFrame({ title, homeLabel, parent }: { title: string; homeLabel?: string; parent?: { href: string; label: string } }) {
  const { dict } = useLang();
  const pathname = usePathname() ?? "/";
  // Persona-true /home: the couple/family home names its own door
  // ("My occasions"); every other host page keeps "Organizer home".
  const home = homeLabel ?? dict.navOrganizerHome;
  const destinations = [
    { href: "/home", label: home, Icon: Home, match: (p: string) => p === "/home" || p.startsWith("/home/") },
    { href: "/templates", label: dict.templatesTitle, Icon: LayoutTemplate, match: (p: string) => p.startsWith("/templates") },
    { href: "/events/new", label: dict.newEvent, Icon: Plus, match: (p: string) => p === "/events/new" },
    { href: "/help", label: dict.trustFooterHelp, Icon: CircleHelp, match: (p: string) => p === "/help" || p === "/privacy" },
  ];
  const deep = pathname.split("/").filter(Boolean).length > 1;
  // Single-gold (Waheed 60-30-10, one distinct element): the gold
  // next-step ring on New event yields whenever a destination is
  // already lit — two gold cues read as two next steps.
  // Inside one event (/events/…) the next step is that event's
  // work, never "create another" — the gold ring yields there too,
  // even though no top-level destination is lit.
  const anyActive =
    destinations.some((d) => d.match(pathname)) ||
    pathname.startsWith("/events/");
  return (
    <div className="wayfinding">
      <nav aria-label={home} className="wayfinding-bar">
        <Link href="/" className="wayfinding-brand" aria-label={dict.brand}>
          <ArchMark />
          <span>{dict.brand}</span>
        </Link>
        <ul className="wayfinding-links">
          {destinations.map(({ href, label, Icon, match }) => {
            const active = match(pathname);
            return (
              <li key={href}>
                <FrameNavItem
                  variant="wayfinding"
                  href={href}
                  label={label}
                  Icon={Icon}
                  active={active}
                  next={href === "/events/new" && !anyActive}
                />
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </nav>
      {deep && (
        <nav aria-label={home} className="wayfinding-crumbs">
          <ol>
            <li><Link href="/home">{parent ? dict.menuMyEvents : home}</Link></li>
            {parent && (
              <>
                <li aria-hidden="true" className="wayfinding-sep">›</li>
                <li className="wayfinding-crumb-parent"><Link href={parent.href}><bdi>{parent.label}</bdi></Link></li>
              </>
            )}
            <li aria-hidden="true" className="wayfinding-sep">›</li>
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}
    </div>
  );
}

export default function HostHeader({
  eyebrow,
  title,
  subline,
  display = false,
  wayfinding = false,
  homeLabel,
  parent,
}: {
  eyebrow: string;
  title: string;
  subline?: string;
  display?: boolean;
  /** Persona-true /home door name; defaults to "Organizer home". */
  homeLabel?: string;
  /** Display masthead + shared wayfinding frame (templates doors):
   *  a persona world stays pure below, but the visitor is never
   *  stranded without labelled exits. Frame owns the toggles. */
  wayfinding?: boolean;
  /** Event parent for deep event pages (guests/settings/duplicate):
   *  crumbs read home › event › page, the event name host-typed. */
  parent?: { href: string; label: string };
}) {
  if (display) {
    return (
      <header className="relative text-center">
        {wayfinding ? (
          <div className="text-start"><WayfindingFrame title={title} /></div>
        ) : (
          <div className="absolute end-0 top-0 flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        )}
        <p className="eyebrow eyebrow-gold pt-12 sm:pt-16">{eyebrow}</p>
        <h1 className="display-promise mx-auto mt-5 max-w-3xl">{title}</h1>
        {subline && <p className="lede mx-auto mt-6 max-w-xl">{subline}</p>}
      </header>
    );
  }
  return (
    <header>
      <WayfindingFrame title={title} homeLabel={homeLabel} parent={parent} />
      <div className="mt-8">
        <p className="eyebrow eyebrow-gold">{eyebrow}</p>
        <h1 className="chrome-title chrome-ink mt-2 text-4xl leading-tight">{title}</h1>
        {subline && (
          <p className="chrome-ink-2 mt-2 max-w-md text-sm leading-relaxed">{subline}</p>
        )}
      </div>
    </header>
  );
}
