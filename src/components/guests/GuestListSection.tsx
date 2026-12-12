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
import { countSeats, guestStatusLabel, seatDisplayLabel } from "@/lib/i18n-client";
import type { GuestView } from "@/lib/types";

export default function GuestListSection({
  guests,
  origin,
  onDownloadCsv,
  removedNotice,
  onUndoRemove,
  onGuestAction,
  removeArmed,
  onSetRemoveArmed,
  onRemoveGuest,
}: {
  guests: GuestView[];
  origin: string;
  onDownloadCsv: () => void;
  removedNotice: { id: string; name: string } | null;
  onUndoRemove: () => void;
  onGuestAction: (guestId: string, action: string, extra?: Record<string, unknown>) => void;
  removeArmed: string | null;
  onSetRemoveArmed: (guestId: string | null) => void;
  onRemoveGuest: (guestId: string, guestName: string) => void;
}) {
  const { dict, lang } = useLang();

  return (
    <>
      {/* Guest list */}
      <section className="mt-6 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.guests}{" "}
            <span className="font-sans tabular-nums">({guests.length})</span>
          </h2>
          {/* v2.5 (A13): CSV export of the guest list / attendance. */}
          <button
            type="button"
            onClick={onDownloadCsv}
            disabled={guests.length === 0}
            className="rounded-full border px-4 py-2 text-xs font-semibold disabled:opacity-40"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.csvExport}
          </button>
        </div>
        {/* Door mode (design §5): how the night actually ran — one
            line, only the methods that happened (a night with 40
            host-confirmed entries tells the host the door team was
            guessing; a night with none shows nothing extra). Guests
            who entered before the method column existed show no tag
            and are not counted — unknown is unknown, never guessed. */}
        {(() => {
          const counts = { qr: 0, code: 0, name: 0, host: 0 };
          for (const g of guests) {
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
          return <p className="mt-2 text-sm opacity-80">{parts.join(" · ")}</p>;
        })()}
        {removedNotice && (
          <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            <span>{dict.guestRemovedNotice.replace("{name}", removedNotice.name)}</span>
            <button
              type="button"
              onClick={onUndoRemove}
              className="rounded-full border px-3 py-1 text-xs font-bold"
            >
              {dict.guestRemovedUndo}
            </button>
          </p>
        )}
        {guests.length === 0 ? (
          <p className="mt-2 text-sm opacity-70">{dict.noGuestsYet}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {guests.map((g) => (
              <li key={g.id} className="rounded-xl bg-black/5 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong>{g.name}</strong>
                    {/* Living Demo (D-LD2): every sample row is
                        labelled, on this list as on every other. */}
                    {g.isSample && <SampleBadge />}
                    {/* Details Wave 1 (Wave 0 §4): "· 1 seat" broke
                        across lines on every row at 390px — the
                        phrase is unbreakable; the name wraps. */}
                    <span className="whitespace-nowrap opacity-70"> · {countSeats(g.partySize, lang)}</span>
                    {g.group && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: "#C9A22766" }}>
                        {g.group}
                      </span>
                    )}
                    {g.accessRequest && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: "#C9A227" }}>
                        {g.accessRequest === "step-free" ? dict.accessStepFree : dict.accessEntrance}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold">
                      {guestStatusLabel(g.status, dict)}
                    </span>
                    {/* Door mode (design §5): how THIS guest entered —
                        one word next to their status, only for guests
                        who arrived with a recorded method. */}
                    {g.status === "ARRIVED" && g.checkinMethod && (
                      <span
                        className="rounded-full border px-2 py-0.5 text-xs font-semibold"
                        style={{ borderColor: "#C9A22766" }}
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
                  <p className="mt-1 opacity-80">
                    <span className="font-semibold">{dict.guestNote}: </span>
                    {g.note}
                  </p>
                )}
                {g.answers && Object.keys(g.answers).length > 0 && (
                  <div className="mt-1 opacity-80">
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
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1 text-xs opacity-70">
                    {dict.phoneLabel}
                    <input
                      defaultValue={g.phone ?? ""}
                      onBlur={(e) => {
                        const value = e.target.value.trim();
                        if (value !== (g.phone ?? "")) {
                          void onGuestAction(g.id, "set-phone", { phone: value || null });
                        }
                      }}
                      placeholder={dict.phonePlaceholder}
                      dir="ltr"
                      className="w-40 rounded-lg border bg-white px-2 py-1 text-xs"
                      style={{ borderColor: "#C9A22766" }}
                    />
                  </label>
                </div>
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
                    <code className="rounded bg-white px-2 py-1 text-xs" dir="ltr">
                      {g.entryCode}
                    </code>
                  )}
                  {g.source === "general" && !g.approved && (
                    <button
                      type="button"
                      onClick={() => onGuestAction(g.id, "approve")}
                      className="rounded-full px-3 py-1.5 text-xs font-bold"
                      style={{ background: "#C9A227", color: "#2A1D13" }}
                    >
                      {dict.approve}
                    </button>
                  )}
                  {removeArmed === g.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-red-800">
                        {dict.removeGuestConfirm.replace("{name}", g.name)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveGuest(g.id, g.name)}
                        className="rounded-full border px-3 py-1.5 text-xs font-bold text-red-800"
                        style={{ borderColor: "#B3261E88" }}
                      >
                        {dict.remove}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetRemoveArmed(null)}
                        className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                        style={{ borderColor: "#C9A22788" }}
                      >
                        {dict.cancel}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveGuest(g.id, g.name)}
                      className="rounded-full border px-3 py-1.5 text-xs font-semibold text-red-800"
                      style={{ borderColor: "#C9A22788" }}
                    >
                      {dict.remove}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
