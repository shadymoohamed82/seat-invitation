"use client";

/**
 * Dashboard masthead (Design3 slice 1 density): one surface card —
 * title, venue/date meta and action pills beside a persona photo
 * panel (imagery depth, host-only; representative room, never a
 * real venue). Same links, ids and copy as before; the photo is
 * chosen from the event-type LABEL for imagery only — behaviour
 * still follows the data, never the type. Wedding stays
 * invitation+RSVP on one link; seating remains opt-in elsewhere.
 */
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import { Copy, FileText, Home, ScanLine, Settings, Users } from "lucide-react";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import { demoEventName, formatEventDateTime, venueLine } from "@/lib/i18n-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";

const PHOTO_BY_TYPE: Record<string, AtmospherePersona> = {
  wedding: "weddings",
  conference: "conferences",
  "annual-dinner": "companies",
  // Occasions open on their own world — never the halls ballroom.
  engagement: "engagement",
  "katb-kitab": "katb-kitab",
  henna: "henna",
  birthday: "birthday",
  graduation: "graduation",
  "baby-shower": "baby-shower",
};

export default function DashboardHeader({
  event,
  venue,
  theme: _theme,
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
}) {
  const { dict, lang } = useLang();
  const persona = PHOTO_BY_TYPE[event.eventType ?? ""] ?? "halls";
  // Check11-c depth: every pill icon+label (same language as the
  // wayfinding bar), still one gold only — demo setup. Choice
  // diet unchanged: same six destinations, scannable at a glance.
  const pillIcon = "h-4 w-4 shrink-0";
  return (
    <header className="host-masthead core-motion core-enter">
      <div className="host-masthead-body">
        <div className="flex items-start justify-between gap-4">
          <p className="eyebrow eyebrow-gold">
            {dict.dashboard} · {dict.live}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
        <h1 className="font-serif mt-2 break-words text-[1.9rem] font-medium leading-[1.12] [overflow-wrap:anywhere] sm:text-4xl">
          <SansDigits text={demoEventName(event.id, event.name, lang)} />
        </h1>
        <p className="chrome-ink-2 mt-2 break-words text-[0.9375rem] leading-relaxed">
          {venue ? <>{venueLine(venue, lang)} · </> : null}
          <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
        </p>
        <nav className="core-stagger mt-5 flex flex-wrap items-center gap-2" aria-label={dict.dashboard}>
          <Link href="/home" className="host-action-pill">
            <Home className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.navOrganizerHome}
          </Link>
          <Link href={`/events/${event.id}/guests`} className="host-action-pill">
            <Users className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.viewGuests}
          </Link>
          <Link href={`/door?event=${event.id}`} className="host-action-pill">
            <ScanLine className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.doorCheckIn}
          </Link>
          <Link id="settings-link" href={settingsHref} className="host-action-pill">
            <Settings className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.eventSettings}
          </Link>
          <Link href={`/events/${event.id}/report`} className="host-action-pill">
            <FileText className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.reportTitle}
          </Link>
          {isDemo ? (
            <Link href={duplicateHref} className="btn-gold inline-flex min-h-10 items-center rounded-full px-4 py-2 text-sm font-bold">
              {dict.demoUseSetup}
            </Link>
          ) : (
            <Link href={duplicateHref} className="host-action-pill">
              <Copy className={pillIcon} strokeWidth={1.8} aria-hidden="true" /> {dict.duplicateEvent}
            </Link>
          )}
        </nav>
        <p className="chrome-ink-2 mt-4 max-w-xl text-sm leading-relaxed">
          {event.doorMode === "name-list" ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
        </p>
      </div>
      <div className="host-masthead-photo" aria-hidden="true">
        <PersonaPhoto persona={persona} sizes="(max-width: 768px) 100vw, 272px" />
      </div>
    </header>
  );
}
