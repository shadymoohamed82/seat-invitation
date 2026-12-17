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
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import FrameNavItem from "@/components/design/FrameNavItem";
import Link from "next/link";
import { Copy, FileText, Home, Link2, ScanLine, Settings, Users } from "lucide-react";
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
  simpleConfirmation = false,
}: {
  event: Event;
  venue: Venue | null | undefined;
  theme: VenueTheme;
  settingsHref: string;
  duplicateHref: string;
  isDemo?: boolean;
  /** Confirmation-only shape: no door to run, so no door pill and
   * no door explainer — an off feature leaves no ghost step. */
  simpleConfirmation?: boolean;
}) {
  const { dict, lang } = useLang();
  const persona = PHOTO_BY_TYPE[event.eventType ?? ""] ?? "halls";
  // Check11-c depth: every pill icon+label (same language as the
  // wayfinding bar), still one gold only — demo setup. Choice
  // diet unchanged: same six destinations, scannable at a glance.
  // Division of labour a stranger can read: the rail/bar (HostMenu)
  // moves between SECTIONS on this page; these pills leave to a
  // PAGE or action, in job order — send the invitation, see who
  // replied, change the invitation & settings, run the door on
  // the night, read the counts. "My events" is the back link
  // above the title, not one pill among equals.
  const goldCls =
    "btn-gold inline-flex items-center gap-[0.45rem] rounded-full px-4 py-2 text-sm font-bold";
  const pills = [
    { href: "#dashboard-share", label: dict.invitationLinks, Icon: Link2,
      className: isDemo ? undefined : goldCls },
    { href: `/events/${event.id}/guests`, label: dict.guests, Icon: Users },
    { href: settingsHref, label: dict.eventSettings, Icon: Settings, id: "settings-link" },
    ...(simpleConfirmation
      ? []
      : [{ href: `/door?event=${event.id}`, label: dict.doorCheckIn, Icon: ScanLine }]),
    { href: `/events/${event.id}/report`, label: dict.reportTitle, Icon: FileText },
  ];
  return (
    <header className="host-masthead core-motion core-enter">
      <div className="host-masthead-body">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link href="/home"
              className="chrome-ink-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold">
              <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span>
              <Home aria-hidden="true" size={16} strokeWidth={1.8} />
              {dict.menuMyEvents}
            </Link>
            <p className="eyebrow eyebrow-gold">
              {dict.menuOverview} · {dict.live}
            </p>
          </div>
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
          {pills.map((pill) => (
            <FrameNavItem key={pill.href} variant="pill" {...pill} />
          ))}
          {isDemo ? (
            <FrameNavItem
              variant="pill"
              href={duplicateHref}
              label={dict.demoUseSetup}
              Icon={Copy}
              className={goldCls}
            />
          ) : (
            <FrameNavItem variant="pill" href={duplicateHref} label={dict.duplicateEvent} Icon={Copy} />
          )}
        </nav>
        {!simpleConfirmation && (
          <p className="chrome-ink-2 mt-4 max-w-xl text-sm leading-relaxed">
            {event.doorMode === "name-list" ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
          </p>
        )}
      </div>
      <div className="host-masthead-photo" aria-hidden="true">
        <PersonaPhoto persona={persona} sizes="(max-width: 768px) 100vw, 272px" />
      </div>
    </header>
  );
}
