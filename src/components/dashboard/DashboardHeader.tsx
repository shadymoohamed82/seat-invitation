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
import { eyebrowGold, type Event, type Venue, type VenueTheme } from "@/lib/types";

export default function DashboardHeader({
  event,
  venue,
  theme,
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
        {/* v2.5 (A11): min-w-0 — without it this flex item refuses
            to shrink below its longest word, so a 120-char spaceless
            name stretches the whole page and break-words never gets
            a constrained line box to break in. */}
        <div className="min-w-0">
          <p className="eyebrow" style={{ color: eyebrowGold(theme) }}>
            {dict.dashboard} · {dict.live}
          </p>
          <h1 className="font-serif mt-1 break-words text-4xl font-semibold leading-tight [overflow-wrap:anywhere]">
            <SansDigits text={demoEventName(event.id, event.name, lang)} />
          </h1>
          <p className="mt-1 break-words text-sm opacity-70">
            {venue ? (
              <>
                {venueLine(venue, lang)} ·{" "}
              </>
            ) : null}
            <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={`/events/${event.id}/guests`}
          className="rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.viewGuests}
        </Link>
        <Link
          href={`/door?event=${event.id}`}
          className="rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.doorCheckIn}
        </Link>
        <Link
          id="settings-link"
          href={settingsHref}
          className="rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: `${theme.gold}88` }}
        >
          {dict.eventSettings}
        </Link>
        <Link
          href={duplicateHref}
          className={
            isDemo
              ? "btn-gold inline-block rounded-full px-4 py-2 text-sm font-bold"
              : "rounded-full border px-4 py-2 text-sm font-semibold"
          }
          style={isDemo ? undefined : { borderColor: `${theme.gold}88` }}
        >
          {isDemo ? dict.demoUseSetup : dict.duplicateEvent}
        </Link>
      </div>
      {/* One line that says what door check-in IS — a first-time host
          must not have to guess what the button does. (v1.1)
          M7-FIX (D2): in name-list mode there is no QR card, so the
          line says guests give their name and the door finds them
          on the list. */}
      <p className="mt-2 text-sm opacity-70">
        {event.doorMode === "name-list"
          ? dict.doorCheckInWhatNameList
          : dict.doorCheckInWhat}
      </p>
    </>
  );
}
