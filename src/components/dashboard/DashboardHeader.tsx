"use client";

/**
 * Occasion bar (design transformation B): 48px, back + occasion
 * name on one line, language/theme, and one quiet More holding
 * Settings · Report · Duplicate. The masthead photo, big title
 * and action pills that filled a phone screen are deleted — the
 * room below carries the emotion line and the one next step.
 * Demo keeps its one quiet setup link inside More.
 */
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import Link from "next/link";
import { demoEventName, formatEventDateTime, venueLine } from "@/lib/i18n-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";

const MORE = {
  en: { more: "More" },
  ar: { more: "المزيد" },
} as const;

export default function DashboardHeader({
  event,
  venue,
  settingsHref,
  duplicateHref,
  isDemo = false,
}: {
  event: Event;
  venue: Venue | null | undefined;
  theme: VenueTheme;
  settingsHref: string;
  duplicateHref: string;
  isDemo?: boolean;
  hubShown?: boolean;
}) {
  const { dict, lang } = useLang();
  const quiet =
    "quiet-link inline-flex min-h-11 items-center px-1 text-sm font-semibold";
  return (
    <header className="core-motion core-enter">
      <div className="flex min-h-12 items-center gap-2">
        <Link
          href="/home"
          aria-label={dict.menuMyEvents}
          className="chrome-ink-2 inline-flex h-11 w-11 shrink-0 items-center justify-center text-lg font-semibold"
        >
          <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold leading-tight" title={demoEventName(event.id, event.name, lang)}>
          <SansDigits text={demoEventName(event.id, event.name, lang)} />
        </h1>
        <div className="flex shrink-0 items-center gap-1">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        <p className="chrome-ink-2 min-w-0 flex-1 text-[13px] leading-relaxed">
          {venue ? <>{venueLine(venue, lang)} · </> : null}
          <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
        </p>
        <details className="relative shrink-0">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold [&::-webkit-details-marker]:hidden">
            {MORE[lang].more}
            <span aria-hidden="true" className="ms-1">⌄</span>
          </summary>
          <nav
            aria-label={MORE[lang].more}
            className="chrome-card absolute end-0 z-30 flex w-52 flex-col p-2"
          >
            <Link href={settingsHref} id="settings-link" className={quiet}>
              {dict.eventSettings}
            </Link>
            <Link href={`/events/${event.id}/report`} className={quiet}>
              {dict.reportTitle}
            </Link>
            <Link href={duplicateHref} className={quiet}>
              {isDemo ? dict.demoUseSetup : dict.duplicateEvent}
            </Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
