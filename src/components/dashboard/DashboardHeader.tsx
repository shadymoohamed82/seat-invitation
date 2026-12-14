"use client";

/**
 * Dashboard header (Wave 3 split of Dashboard.tsx) — the event
 * title line, the Guests / Door / Settings / Duplicate links, and
 * the one line that says what door check-in IS. Moved verbatim;
 * no copy, class, or link change.
 */
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { demoEventName, formatEventDateTime, venueLine } from "@/lib/i18n-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";

export default function DashboardHeader({
  event,
  venue,
  theme: _theme,
  settingsHref,
  duplicateHref,
  isDemo = false,
}: {
  event: Event;
  // Phase 3 (M2–M4 guard, §7.4): null/undefined for a no-hall event
  // — the venue line hides instead of crashing on venue.name.
  venue: Venue | null | undefined;
  theme: VenueTheme;
  settingsHref: string;
  duplicateHref: string;
  /**
   * Step 5 (integration round, D4): true only for the hosted demo
   * event — the Duplicate link becomes the gold "Use this setup for
   * your event" funnel entry instead of a plain Duplicate pill.
   */
  isDemo?: boolean;
}) {
  const { dict, lang } = useLang();
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow eyebrow-gold">
            {dict.dashboard} · {dict.live}
          </p>
          <h1 className="font-serif mt-3 break-words text-[2.75rem] font-medium leading-[1.08] [overflow-wrap:anywhere] sm:text-5xl">
            <SansDigits text={demoEventName(event.id, event.name, lang)} />
          </h1>
          <p className="chrome-ink-2 mt-3 break-words text-[0.9375rem] leading-relaxed">
            {venue ? (
              <>
                {venueLine(venue, lang)} ·{" "}
              </>
            ) : null}
            <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-1">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* Masthead actions: quiet text links under one hairline; the
          demo funnel is the single primary. Tonight, below, is the
          host's one clear next step — these are doors, not alarms. */}
      <nav className="host-actions chrome-border mt-8 flex flex-wrap items-center gap-x-6 gap-y-1 border-t pt-2" aria-label={dict.dashboard}>
        <Link href={`/events/${event.id}/guests`} className="quiet-link text-sm font-semibold">
          {dict.viewGuests}
        </Link>
        <Link href={`/door?event=${event.id}`} className="quiet-link text-sm font-semibold">
          {dict.doorCheckIn}
        </Link>
        <Link id="settings-link" href={settingsHref} className="quiet-link text-sm font-semibold">
          {dict.eventSettings}
        </Link>
        {isDemo ? (
          <Link href={duplicateHref} className="btn-gold ms-auto rounded-md px-4 py-2.5 text-sm font-bold">
            {dict.demoUseSetup}
          </Link>
        ) : (
          <Link href={duplicateHref} className="quiet-link ms-auto text-sm font-semibold">
            {dict.duplicateEvent}
          </Link>
        )}
      </nav>
      <p className="chrome-ink-2 mt-3 max-w-xl text-sm leading-relaxed">
        {event.doorMode === "name-list"
          ? dict.doorCheckInWhatNameList
          : dict.doorCheckInWhat}
      </p>
    </>
  );
}
