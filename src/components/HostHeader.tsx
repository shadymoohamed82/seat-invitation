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

function ArchMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" aria-hidden="true">
      <path d="M5 21V11a7 7 0 0 1 14 0v10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12 3.5l1.1 2.6L15.7 7l-2.6 1.1L12 10.7l-1.1-2.6L8.3 7l2.6-.9L12 3.5z" fill="currentColor" />
    </svg>
  );
}

function WayfindingFrame({ title, homeLabel }: { title: string; homeLabel?: string }) {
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
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`wayfinding-link${active ? " is-active" : ""}${href === "/events/new" ? " is-next" : ""}`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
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
            <li><Link href="/home">{home}</Link></li>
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
      <WayfindingFrame title={title} homeLabel={homeLabel} />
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
