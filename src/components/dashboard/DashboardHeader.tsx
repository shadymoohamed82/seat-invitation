"use client";

/**
 * Occasion bar (design transformation B): 48px, back + occasion
 * name on one line, language/theme, and one quiet More holding
 * Settings · Report · Duplicate. The masthead photo, big title
 * and action pills that filled a phone screen are deleted — the
 * room below carries the emotion line and the one next step.
 * Demo keeps its one quiet setup link inside More.
 */
import { useEffect, useRef } from "react";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import Link from "next/link";
import { demoEventName, formatEventDateTime, venueLine } from "@/lib/i18n-client";
import type { Event, Venue, VenueTheme } from "@/lib/types";
import { BackLink } from "@/components/shared/back-link";
import { localizedHref } from "@/lib/shared/public-lang";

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
  const moreRef = useRef<HTMLDetailsElement>(null);
  // A disclosure menu closes like every other menu here:
  // Escape (focus back to "More") and outside tap. Native
  // <details> alone left it hanging over the room.
  useEffect(() => {
    const el = moreRef.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);
  const quiet =
    "quiet-link inline-flex min-h-11 items-center px-1 text-sm font-semibold";
  return (
    <header className="core-motion core-enter">
      {/* Named back (Design32): «‹ My events» in words above the
          occasion name — where-am-I reads My events › occasion,
          never a lone arrow. */}
      <BackLink href={localizedHref("/home", lang)} label={dict.menuMyEvents} />
      <div className="flex min-h-12 items-center gap-2">
        <h1 className="chrome-title min-w-0 flex-1 truncate text-2xl leading-tight" title={demoEventName(event.id, event.name, lang)}>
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
        <details ref={moreRef} className="dashboard-more relative shrink-0">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold [&::-webkit-details-marker]:hidden">
            {MORE[lang].more}
            <span aria-hidden="true" className="dashboard-more-chevron ms-1 inline-block">⌄</span>
          </summary>
          <nav
            aria-label={MORE[lang].more}
            className="dashboard-more-panel chrome-card absolute end-0 z-30 flex w-52 flex-col p-2"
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
