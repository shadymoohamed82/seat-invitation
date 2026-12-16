"use client";

/**
 * Settings header (row 5, slice 5G): title, theme/language toggles,
 * back link, sticky section nav, and the save/moved-guest notices.
 * Extracted verbatim from SettingsForm; the form owns all state and
 * passes values + the notice setter down. Renders only.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import HostHeader from "@/components/HostHeader";
import { useScrollSpy } from "@/components/shared/useScrollSpy";
import { SETTINGS_GROUPS } from "./settingsGroups";

const GROUP_ANCHORS = SETTINGS_GROUPS.map((g) => g.anchor);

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
  // Clarity slice C (audit P1-7): the sticky group nav lights the
  // group being read — same scroll-spy band as the dashboard.
  const [activeGroup, setActiveGroup] = useScrollSpy(GROUP_ANCHORS);
  return (
    <>
        <HostHeader eyebrow={eventName} title={dict.eventSettings} parent={{ href: `/events/${eventId}`, label: eventName }} />

        <p className="mt-5">
          <Link href={`/events/${eventId}`} className="quiet-link text-sm font-semibold">
            <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {dict.backToDashboard}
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
          <div className="anchor-nav-row host-actions flex gap-x-2 whitespace-nowrap">
            {SETTINGS_GROUPS.map((g)=>{
              const active = activeGroup === g.anchor;
              return (
                <a
                  key={g.id}
                  href={`#${g.anchor}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setActiveGroup(g.anchor)}
                  className={`anchor-nav-link inline-flex min-h-11 items-center rounded-full border border-transparent px-4 py-2 text-sm font-semibold${active ? " is-active" : ""}`}
                >
                  {dict[g.titleKey]}
                </a>
              );
            })}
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
