"use client";
/**
 * Transform4: settings live in the rooms, so the old page header,
 * back link and sticky group nav are dead — the room heading is
 * the wayfinding. Only the notices survive, beside the room's
 * own fields: error, saved, date-moved, guests-moved.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice } from "@/components/ui";

export default function SettingsHeaderSection({
  notice,
  onDismissNotice,
  saved,
  dateChangedNote,
  movedGuests,
}: {
  notice: { title: string; reason?: string; action?: string } | null;
  onDismissNotice: () => void;
  saved: boolean;
  dateChangedNote: boolean;
  movedGuests: string[];
}) {
  const { dict } = useLang();
  return (
    <>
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
      {saved && dateChangedNote && (
        <p className="chrome-card mt-2 p-3 text-sm" style={{ borderColor: "var(--chrome-line)" }}>
          {dict.timeChangeNotice}
        </p>
      )}
      {movedGuests.length > 0 && (
        <p className="chrome-card mt-2 p-3 text-sm" style={{ borderColor: "var(--chrome-line)" }}>
          {movedGuests.map((n) => dict.venueChangedMoved.replace("{name}", n)).join(" · ")}
        </p>
      )}
    </>
  );
}
