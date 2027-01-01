"use client";

/**
 * Guest list section (feature-boundaries row 4D): saved guests with
 * status, seats, phone, copy-link, approve and remove/undo, extracted
 * verbatim from GuestManager. State stays in GuestManager; this
 * section only renders and calls back.
 */
import { useLang } from "@/components/LanguageProvider";
import { CopyButton } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import { TeachingEmptyState } from "@/components/help";
import { EMPTY_COPY } from "@/lib/help-journeys";
import { countSeats, formatEventDate, formatEventTime, guestStatusLabel, seatDisplayLabel } from "@/lib/i18n-client";
import { guestChaseLabel, guestSendActionLabel, guestWhatsAppUrl } from "@/components/guests/guest-send";
import type { Event } from "@/lib/types";
import type { GuestView } from "@/lib/types";
import GuestFilterBar from "@/components/guests/GuestFilterBar";
import { isWaitingApproval } from "@/lib/shared/host-needs";
import GuestBulkBar, { type BulkChange } from "@/components/guests/GuestBulkBar";
import type { BulkHistoryEntry } from "@/components/guests/GuestBulkPreview";
import type { BulkPreviewGuest } from "@/lib/shared/guest-bulk-preview";
import type {
  GuestFilter,
  GuestFilterOptions,
  GuestStatusCounts,
} from "@/lib/shared/guest-filter";

export default function GuestListSection({
  hideHeading = false,
  guests,
  doorBreakdownGuests,
  totalGuests,
  filter,
  onFilterChange,
  accessCount,
  accessOnly,
  onAccessToggle,
  statusCounts,
  filterOptions,
  mealOptions,
  mealLabel,
  selected,
  bulkCount,
  bulkPreviewGuests,
  bulkHiddenSelected,
  bulkWorking,
  bulkNotice,
  bulkUndoAuditId,
  bulkUndoSecondsLeft,
  bulkHistory,
  onToggleSelected,
  onSelectShown,
  onClearSelection,
  onBulk,
  onBulkUndo,
  origin,
  onDownloadCsv,
  removedNotice,
  onUndoRemove,
  onGuestAction,
  removeArmed,
  onSetRemoveArmed,
  onRemoveGuest,
  revokeArmed,
  onSetRevokeArmed,
  onRevokeGuest,
  revokeWorking,
  revokeNotice,
  revokeFailed,
  onAddGuests,
  addOpen = false,
  event = null,
  hasSeating = true,
  reminded,
  onRemind,
  onInviteSent,
}: {
  /** P1-D: embedded in the Guests room, the room H2 already names
   * this list — a second "Guests" heading is clutter. */
  hideHeading?: boolean;
  /** The filtered guests to show; totalGuests is the full count. */
  guests: GuestView[];
  /** The whole list for the door breakdown: how the night ran
   * must not change when a filter narrows the view. */
  doorBreakdownGuests?: GuestView[];
  totalGuests: number;
  filter: GuestFilter;
  onFilterChange: (filter: GuestFilter) => void;
  accessCount: number;
  accessOnly: boolean;
  onAccessToggle: (next: boolean) => void;
  statusCounts: GuestStatusCounts;
  filterOptions: GuestFilterOptions;
  mealOptions: string[];
  mealLabel: (meal: string) => string;
  selected: ReadonlySet<string>;
  /** Selected ∩ shown — exactly what bulk would act on. */
  bulkCount: number;
  bulkPreviewGuests: BulkPreviewGuest[];
  bulkHiddenSelected: number;
  bulkWorking: boolean;
  bulkNotice: string | null;
  bulkUndoAuditId: string | null;
  bulkUndoSecondsLeft: number;
  bulkHistory: BulkHistoryEntry[];
  onToggleSelected: (guestId: string) => void;
  onSelectShown: () => void;
  onClearSelection: () => void;
  onBulk: (change: BulkChange) => void;
  onBulkUndo: (auditId: string) => void;
  origin: string;
  onDownloadCsv: () => void;
  removedNotice: { id: string; name: string } | null;
  onUndoRemove: () => void;
  onGuestAction: (guestId: string, action: string, extra?: Record<string, unknown>) => void;
  removeArmed: string | null;
  onSetRemoveArmed: (guestId: string | null) => void;
  onRemoveGuest: (guestId: string, guestName: string) => void;
  /** ATLAS W2-11: revoke a forwarded link from the row. */
  revokeArmed: string | null;
  onSetRevokeArmed: (guestId: string | null) => void;
  onRevokeGuest: (guestId: string, guestName: string) => void;
  revokeWorking: boolean;
  revokeNotice: { id: string; name: string; token: string } | null;
  revokeFailed: boolean;
  onAddGuests?: () => void;
  addOpen?: boolean;
  /** Row send/remind (Rebuild38): the one list carries the chase
   * action; absent event = no send voice, never a dead button. */
  event?: Event | null;
  hasSeating?: boolean;
  reminded?: ReadonlySet<string>;
  onRemind?: (id: string) => void;
  onInviteSent?: (id: string) => void;
}) {
  const { dict, lang } = useLang();

  return (
    <>
      {/* Guest list */}
      <section data-work-list className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!hideHeading && <h2 className="text-base font-bold">{dict.guests}</h2>}
          {/* v2.5 (A13): CSV export of the guest list / attendance. */}
          {totalGuests > 0 && (
            <button
              type="button"
              onClick={onDownloadCsv}
              className="btn-secondary rounded-full border px-4 py-2 text-xs font-semibold"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {dict.csvExport}
            </button>
          )}
        </div>
        {/* Screen F: sticky filter bar under the guest header, then
            the bulk bar. Both act on the shown (filtered) set only. */}
        {totalGuests > 0 && (
          <>
            <GuestFilterBar
              filter={filter}
              onFilterChange={onFilterChange}
              counts={statusCounts}
              options={filterOptions}
              shown={guests.length}
              total={totalGuests}
              mealLabel={mealLabel}
              accessCount={accessCount}
              accessOnly={accessOnly}
              onAccessToggle={onAccessToggle}
              onAddGuests={onAddGuests}
              addOpen={addOpen}
            />
            <GuestBulkBar
              selectedCount={bulkCount}
              shownCount={guests.length}
              previewGuests={bulkPreviewGuests}
              hiddenSelected={bulkHiddenSelected}
              undoAuditId={bulkUndoAuditId}
              undoSecondsLeft={bulkUndoSecondsLeft}
              history={bulkHistory}
              onUndo={onBulkUndo}
              mealOptions={mealOptions}
              mealLabel={mealLabel}
              working={bulkWorking}
              notice={bulkNotice}
              onSelectShown={onSelectShown}
              onClearSelection={onClearSelection}
              onBulk={onBulk}
            />
          </>
        )}
        {/* Door mode (design §5): how the night actually ran — one
            line, only the methods that happened (a night with 40
            host-confirmed entries tells the host the door team was
            guessing; a night with none shows nothing extra). Guests
            who entered before the method column existed show no tag
            and are not counted — unknown is unknown, never guessed. */}
        {(() => {
          const counts = { qr: 0, code: 0, name: 0, host: 0 };
          for (const g of doorBreakdownGuests ?? guests) {
            if (g.status !== "ARRIVED") continue;
            if (g.checkinMethod === "qr") counts.qr++;
            else if (g.checkinMethod === "typed-code") counts.code++;
            else if (g.checkinMethod === "manual-name") counts.name++;
            else if (g.checkinMethod === "manual-host-confirmed") counts.host++;
          }
          const parts: string[] = [];
          if (counts.qr > 0) parts.push(dict.doorBreakdownQr.replace("{n}", String(counts.qr)));
          if (counts.code > 0) parts.push(dict.doorBreakdownCode.replace("{n}", String(counts.code)));
          if (counts.name > 0) parts.push(dict.doorBreakdownName.replace("{n}", String(counts.name)));
          if (counts.host > 0) parts.push(dict.doorBreakdownHost.replace("{n}", String(counts.host)));
          if (parts.length === 0) return null;
          return <p className="mt-2 text-sm chrome-ink-2">{parts.join(" · ")}</p>;
        })()}
        {revokeNotice && (
          <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            <span>{dict.guestRevokeDone.replace("{name}", revokeNotice.name)}</span>
            <CopyButton
              text={`${origin}/invite/${revokeNotice.token}`}
              label={dict.copyLink}
            />
          </p>
        )}
        {revokeFailed && (
          <p className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm">
            {dict.guestRevokeFailed}
          </p>
        )}
        {removedNotice && (
          <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            <span>{dict.guestRemovedNotice.replace("{name}", removedNotice.name)}</span>
            <button
              type="button"
              onClick={onUndoRemove}
              className="btn-secondary rounded-full border px-3 py-1 text-xs font-bold"
            >
              {dict.guestRemovedUndo}
            </button>
          </p>
        )}
        {totalGuests === 0 ? (
          /* Shape S10: teach by example — one person first,
             watch the reply arrive here (plan §5.5). */
          <TeachingEmptyState
            title={dict.mascotEmpty}
            example={`${dict.noGuestsYet} ${EMPTY_COPY[lang].guestsExample}`}
          />
        ) : guests.length === 0 ? (
          <div className="mt-4 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-4 text-sm">
            <p className="font-semibold">{dict.guestFilterNoResults}</p>
            <p className="mt-1 chrome-ink-2">{dict.guestFilterNoResultsBody}</p>
          </div>
        ) : (
          <>
          {/* Transform3: mobile = calm cards; desktop = aligned
              table columns with a header row (same rows, same
              actions — no duplicate surface). */}
          <div data-guest-table-head aria-hidden className="mt-3 hidden px-3 pb-1 text-xs font-bold uppercase tracking-wide opacity-60 lg:grid lg:grid-cols-[1fr_auto]">
            <span>{dict.guests}</span>
            <span>{dict.guestStatusHeading}</span>
          </div>
          <ul data-guest-list className="mt-2 divide-y" style={{ borderColor: "var(--chrome-line)" }}>
            {guests.map((g) => (
              <li key={g.id} data-work-row className="flex-col !items-stretch py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-start gap-2">
                    <label className="-m-2 flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        checked={selected.has(g.id)}
                        onChange={() => onToggleSelected(g.id)}
                        aria-label={dict.guestSelectOne.replace("{name}", g.name)}
                        className="h-5 w-5"
                      />
                    </label>
                    <span>
                    <strong>{g.name}</strong>
                    {/* Living Demo (D-LD2): every sample row is
                        labelled, on this list as on every other. */}
                    {g.isSample && <SampleBadge />}
                    {/* Details Wave 1 (Wave 0 §4): "· 1 seat" broke
                        across lines on every row at 390px — the
                        phrase is unbreakable; the name wraps. */}
                    <span className="whitespace-nowrap chrome-ink-2"> · {countSeats(g.partySize, lang)}</span>
                    {g.group && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
                        {g.group}
                      </span>
                    )}
                    {g.accessRequest && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: "var(--chrome-accent-solid)" }}>
                        {g.accessRequest === "step-free" ? dict.accessStepFree : dict.accessEntrance}
                      </span>
                    )}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="rounded-full bg-[var(--chrome-surface)] px-2 py-0.5 text-xs font-semibold">
                      {guestStatusLabel(g.status, dict)}
                    </span>
                    {/* Door mode (design §5): how THIS guest entered —
                        one word next to their status, only for guests
                        who arrived with a recorded method. */}
                    {event && guestChaseLabel(g, dict) && (
                      <span data-guest-chase className="rounded-full border px-2 py-0.5 text-xs font-semibold"
                        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
                        {guestChaseLabel(g, dict)}
                      </span>
                    )}
                    {g.status === "ARRIVED" && g.checkinMethod && (
                      <span
                        className="rounded-full border px-2 py-0.5 text-xs font-semibold"
                        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                      >
                        {g.checkinMethod === "qr"
                          ? dict.doorMethodQr
                          : g.checkinMethod === "typed-code"
                            ? dict.doorMethodCode
                            : g.checkinMethod === "manual-name"
                              ? dict.doorMethodName
                              : dict.doorMethodHost}
                      </span>
                    )}
                  </span>
                </div>
                {/* v2.5 (B): seat labels are LTR codes — isolated in
                    their own line, so "2 المقاعدT-03 · 2, T-03 · 1"
                    can never stick together and flip again. */}
                {g.seats.length > 0 && (
                  <p dir="ltr" className="mt-1 text-start">
                    {g.seats
                      .map((s) => seatDisplayLabel(s.tableKind, s.tableLabel, s.seatLabel, dict))
                      .join(", ")}
                  </p>
                )}
                {/* v2.5 (A4): the guest's note and their answers to the
                    host's custom questions — the host sees them here. */}
                {g.note && (
                  <p className="mt-1 chrome-ink-2">
                    <span className="font-semibold">{dict.guestNote}: </span>
                    {g.note}
                  </p>
                )}
                {g.answers && Object.keys(g.answers).length > 0 && (
                  <div className="mt-1 chrome-ink-2">
                    <span className="font-semibold">{dict.guestAnswers}: </span>
                    {Object.entries(g.answers).map(([q, a]) => (
                      <span key={q} className="me-3">
                        {q} — {a}
                      </span>
                    ))}
                  </div>
                )}
                {/* v2.5 (A13/A14): the phone, editable in place — it
                    feeds the WhatsApp invite. */}
                {!g.isSample && (
                <details data-work-sheet className="mt-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold [&::-webkit-details-marker]:hidden">
                    {dict.guestNameLabel} · {dict.phoneLabel}
                    <span aria-hidden className="chrome-ink-2 ms-2">⌄</span>
                  </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {/* Name-system: the name, editable in place — a
                      typo is fixable; link/seat/history untouched. */}
                  {!g.isSample && (
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-xs chrome-ink-2 sm:flex-none">
                      {dict.guestNameLabel}
                      <input
                        key={g.name}
                        defaultValue={g.name}
                        maxLength={120}
                        aria-label={`${dict.guestNameLabel}: ${g.name}`}
                        title={dict.guestRenameHint}
                        onBlur={(e) => {
                          const value = e.target.value.trim();
                          if (value && value !== g.name) {
                            void onGuestAction(g.id, "rename", { name: value });
                          } else {
                            e.target.value = g.name;
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base sm:max-w-56"
                        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                      />
                    </label>
                  )}
                  {!g.isSample && (
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-xs chrome-ink-2 sm:flex-none">
                    {dict.phoneLabel}
                    <input
                      key={g.phone ?? ""}
                      defaultValue={g.phone ?? ""}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (value !== (g.phone ?? "")) {
                          void onGuestAction(g.id, "set-phone", { phone: value || null });
                        }
                      }}
                      type="tel" inputMode="tel" autoComplete="tel" placeholder={dict.phonePlaceholder}
                      dir="ltr"
                      className="min-h-11 min-w-0 flex-1 rounded-lg border bg-[var(--chrome-surface)] px-3 py-2 text-base sm:max-w-48"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    />
                  </label>
                  )}
                </div>
                </details>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {/* Living Demo (D-LD6): a sample guest has no
                      invite link to copy — visitors join through the
                      general link as themselves. The entry code stays
                      visible (it is what lets a visitor play with
                      check-in as the sample). */}
                  {g.token && !g.isSample && (
                    <CopyButton
                      text={`${origin}/invite/${g.token}`}
                      label={dict.copyLink}
                    />
                  )}
                  {g.entryCode && (
                    <code className="rounded bg-[var(--chrome-surface)] px-2 py-1 text-xs" dir="ltr">
                      {g.entryCode}
                    </code>
                  )}
                  {event && (() => {
                    const url = guestWhatsAppUrl({
                      guest: g, eventName: event.name,
                      dateText: formatEventDate(new Date(event.date), lang),
                      timeText: formatEventTime(new Date(event.date), lang),
                      origin, hasSeating, labels: dict,
                    });
                    const label = guestSendActionLabel(g, reminded ?? new Set(), dict);
                    if (!url || !label) return null;
                    const notSent = guestChaseLabel(g, dict) === dict.hnNotSent;
                    return (
                      <a href={url} target="_blank" rel="noreferrer" data-guest-send
                        onClick={() => (notSent ? onInviteSent?.(g.id) : onRemind?.(g.id))}
                        className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-bold"
                        style={{ borderColor: "var(--chrome-accent-solid)" }}>
                        {label}<span className="sr-only"> {dict.opensWhatsApp}</span>
                      </a>
                    );
                  })()}
                  {isWaitingApproval(g) && (
                    <button
                      type="button"
                      onClick={() => onGuestAction(g.id, "approve")}
                      className="inline-flex min-h-11 items-center rounded-full px-3 py-1.5 text-xs font-bold"
                      style={{ background: "var(--chrome-accent-solid)", color: "var(--ink-on-gold)" }}
                    >
                      {dict.approve}
                    </button>
                  )}
                  {/* ATLAS W2-11: a forwarded link dies from the
                      row. Sample guests have no link to revoke. */}
                  {g.token && !g.isSample && revokeArmed !== g.id && (
                    <button
                      type="button"
                      onClick={() => onSetRevokeArmed(g.id)}
                      className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    >
                      {dict.guestRevokeLink}
                    </button>
                  )}
                  {removeArmed === g.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--chrome-danger)]">
                        {dict.removeGuestConfirm.replace("{name}", g.name)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveGuest(g.id, g.name)}
                        className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-bold text-[var(--chrome-danger)]"
                        style={{ borderColor: "var(--chrome-danger-hairline)" }}
                      >
                        {dict.remove}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetRemoveArmed(null)}
                        className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold"
                        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                      >
                        {dict.cancel}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveGuest(g.id, g.name)}
                      className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                    >
                      {dict.remove}
                    </button>
                  )}
                </div>
                {revokeArmed === g.id && (
                  <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <p className="text-sm font-semibold">
                      {dict.guestRevokeConfirm.replaceAll("{name}", g.name)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={revokeWorking}
                        onClick={() => onRevokeGuest(g.id, g.name)}
                        className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-40 text-[var(--chrome-danger)]"
                        style={{ borderColor: "var(--chrome-danger-hairline)" }}
                      >
                        {revokeWorking ? dict.guestRevokeWorking : dict.guestRevokeDo}
                      </button>
                      <button
                        type="button"
                        disabled={revokeWorking}
                        onClick={() => onSetRevokeArmed(null)}
                        className="inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                        style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                      >
                        {dict.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          </>
        )}
      </section>
    </>
  );
}
