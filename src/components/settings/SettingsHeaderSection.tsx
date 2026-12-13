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
import type { VenueTheme } from "@/lib/types";

export default function SettingsHeaderSection({
  eventId,
  eventName,
  theme,
  notice,
  onDismissNotice,
  saved,
  dateChangedNote,
  movedGuests,
}: {
  eventId: string;
  eventName: string;
  theme: VenueTheme;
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
            <p className="eyebrow" style={{ color: theme.gold }}>
              {eventName}
            </p>
            <h1 className="font-serif mt-1 text-4xl font-semibold">{dict.eventSettings}</h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </header>

        <p className="mt-4">
          <Link href={`/events/${eventId}`} className="text-sm underline">
            ← {dict.backToDashboard}
          </Link>
        </p>

        {/* Step 8 (F P6): sticky section nav — the page is long
            enough that the host needs a way back to any section
            without scrolling. One scrollable row of pills, in the
            same order as the sections below — Event, Guests,
            Door, Access, then delete alone (slice 6). */}
        <nav
          className="sticky top-0 z-10 -mx-4 mt-4 overflow-x-auto px-4 py-3"
          style={{ background: theme.bg }}
          aria-label={dict.eventSettings}
        >
          <div className="flex gap-2 whitespace-nowrap">
            {(
              [
                ["settings-name", dict.eventName],
                ["settings-date", dict.eventDate],
                ["settings-meals", dict.mealOptions],
                ["settings-invite", dict.inviteText],
                ["settings-questions", dict.customQuestions],
                ["settings-theme", dict.eventTheme],
                ["settings-identity", dict.identityTitle],
                ["settings-seating", dict.seatingTitle],
                ["settings-venue", dict.venueChangeTitle],
                ["settings-place", dict.thePlace],
                ["settings-map", dict.editMap],
                ["settings-deadline", dict.numbersDeadline],
                ["settings-pick", dict.dialTitle],
                ["settings-disposition", dict.deadlineDispositionTitle],
                ["settings-door", dict.doorModeTitle],
                ["settings-pin", dict.doorPinLabel],
                ["settings-delete", dict.deleteEvent],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                href={`#${href}`}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: `${theme.gold}66` }}
              >
                {label}
              </a>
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
          <p className="mt-4 rounded-xl border p-3 text-sm font-semibold" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            ✓ {dict.settingsSaved}
          </p>
        )}
        {/* v2.5 (A10): the time moved — say plainly that guests are
            NOT told automatically, so the host sends the new time. */}
        {saved && dateChangedNote && (
          <p className="mt-2 rounded-xl border p-3 text-sm" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            {dict.timeChangeNotice}
          </p>
        )}
        {movedGuests.length > 0 && (
          <p className="mt-2 rounded-xl border p-3 text-sm" style={{ background: theme.surface, borderColor: `${theme.gold}66` }}>
            {movedGuests.map((n) => dict.venueChangedMoved.replace("{name}", n)).join(" · ")}
          </p>
        )}
    </>
  );
}
