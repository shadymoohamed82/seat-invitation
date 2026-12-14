"use client";

/**
 * Settings header (row 5, slice 5G): title, theme/language toggles,
 * back link, sticky section nav, and the save/moved-guest notices.
 * Extracted verbatim from SettingsForm; the form owns all state and
 * passes values + the notice setter down. Renders only.
 */
import Link from "next/link";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, ErrorNotice } from "@/components/ui";
import { SETTINGS_GROUPS } from "./settingsGroups";

export default function SettingsHeaderSection({
  eventId,
  eventName,
  notice,
  onDismissNotice,
  saved,
  dateChangedNote,
  movedGuests,
}: {
  eventId: string;
  eventName: string;
  notice: { title: string; reason?: string; action?: string } | null;
  onDismissNotice: () => void;
  saved: boolean;
  dateChangedNote: boolean;
  movedGuests: string[];
}) {
  const { dict } = useLang();
  return (
    <>
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow eyebrow-gold">
              {eventName}
            </p>
            <h1 className="chrome-title mt-3 text-4xl sm:text-[2.75rem] sm:leading-[1.1]">{dict.eventSettings}</h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </header>

        <p className="mt-5">
          <Link href={`/events/${eventId}`} className="quiet-link text-sm font-semibold">
            ← {dict.backToDashboard}
          </Link>
        </p>

        {/* Step 8 (F P6): sticky section nav — the page is long
            enough that the host needs a way back to any section
            without scrolling. One scrollable row of pills, in the
            same order as the sections below — Event, Guests,
            Door, Access, then delete alone (slice 6). */}
        {/* R2-3: group nav only — Event · Guests · Door · Access.
            Seventeen field pills were clutter; groups are the
            host's mental model and each is one tap away. */}
        <nav className="chrome-bg chrome-border sticky top-0 z-10 -mx-5 mt-8 overflow-x-auto border-b px-5 py-2 sm:-mx-8 sm:px-8" aria-label={dict.eventSettings}>
          <div className="host-actions flex gap-x-6 whitespace-nowrap">
            {SETTINGS_GROUPS.map((g)=>(
              <a key={g.id} href={`#${g.anchor}`} className="quiet-link text-sm font-semibold">{dict[g.titleKey]}</a>
            ))}
          </div>
        </nav>

        {notice && (
          <div className="mt-4">
            <ErrorNotice
              title={notice.title}
              reason={notice.reason}
              action={notice.action}
              onDismiss={onDismissNotice}
            />
          </div>
        )}
        {saved && (
          <p className="chrome-success mt-6 rounded-md px-4 py-3 text-sm font-semibold">
            ✓ {dict.settingsSaved}
          </p>
        )}
        {/* v2.5 (A10): the time moved — say plainly that guests are
            NOT told automatically, so the host sends the new time. */}
        {saved && dateChangedNote && (
          <p className="chrome-card mt-2 p-3 text-sm" style={{borderColor:"var(--chrome-line)"}}>
            {dict.timeChangeNotice}
          </p>
        )}
        {movedGuests.length > 0 && (
          <p className="chrome-card mt-2 p-3 text-sm" style={{borderColor:"var(--chrome-line)"}}>
            {movedGuests.map((n) => dict.venueChangedMoved.replace("{name}", n)).join(" · ")}
          </p>
        )}
    </>
  );
}
