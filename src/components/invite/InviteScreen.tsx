"use client";

/**
 * Guest journey, step 1 — the cinematic invitation.
 * Monogram seal, script event name, guest name, date/time, venue, the
 * host's welcome text when set. An assigned (VIP) guest sees their
 * reserved seat here and goes straight to confirmation; everyone else
 * goes to the hall map.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, SansDigits } from "@/components/ui";
import { formatEventDate, formatEventTime, venueLine } from "@/lib/i18n-client";
import type { Event, Guest, Venue, VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";

export default function InviteScreen({
  event,
  venue,
  guest,
  seatsSummary,
  theme,
  busy,
  declineArmed,
  notice,
  onCancelDecline,
  onChooseSeat,
  onDecline,
  onDismissNotice,
}: {
  event: Event;
  venue: Venue;
  guest: Guest;
  /** e.g. "T-03 · 4" or "Row C · Seat 12" — the VIP's reserved seat. */
  seatsSummary: string;
  theme: VenueTheme;
  busy: boolean;
  /** v2.5 (B): the first "Can't make it" tap arms the confirm. */
  declineArmed: boolean;
  /** Wave 6 (K3): a failed decline sets this in the hook — the
   *  confirm dialog closes, so the notice renders here, next to the
   *  decline control, instead of nowhere. Same ErrorNotice pattern
   *  as HallStep / ConfirmStep / ChangeStep. */
  notice: MapNotice | null;
  onCancelDecline: () => void;
  onChooseSeat: () => void;
  onDecline: () => void;
  onDismissNotice: () => void;
}) {
  const { dict, lang } = useLang();
  const date = new Date(event.date);
  const dateStr = formatEventDate(date, lang);
  const timeStr = formatEventTime(date, lang);

  return (
    <section className="rise mt-4 text-center">
      {/* Monogram seal — bigger and heavier in v1.3: it is the first
          thing the guest sees, and it carries the event's identity.
          v1.5 (P0-1): this used to carry -mt-8, which pulled the whole
          section up OVER the header — the header's language toggle sat
          under the hero and could not be tapped, at 1280 and at 390.
          The seal now sits below the header like every other step; the
          toggle-click check in scripts/verify-screens.ts proves it. */}
      <div
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 font-serif text-4xl font-bold shadow-xl"
        style={{
          borderColor: theme.gold,
          background: theme.bg,
          color: theme.gold,
        }}
      >
        {event.name.charAt(0).toUpperCase()}
      </div>
      <p className="eyebrow mt-6" style={{ color: theme.gold }}>
        {dict.cordiallyInvited}
      </p>
      <h1 className="font-script mt-4 break-words text-6xl leading-tight [overflow-wrap:anywhere]" style={{ color: theme.ink }}>
        <SansDigits text={event.name} />
      </h1>
      <div className="divider-diamond mx-auto mt-6 max-w-xs">
        <span className="text-xs" style={{ color: theme.gold }}>
          ◆
        </span>
      </div>
      {/* v2.4 (item 7): the guest name is serif — "Guest 1" rendered
          as "Guest I". Digits ride in a sans span (see ui.tsx). */}
      <p className="mt-6 break-words font-serif text-3xl font-bold">
        <SansDigits text={guest.name} />
      </p>
      {event.inviteText && (
        <p className="mx-auto mt-4 max-w-sm break-words text-sm leading-relaxed opacity-80">
          {event.inviteText}
        </p>
      )}
      {/* v2.5 (B): the date + time line is bidi-isolated — in Arabic
          the weekday, date and time used to garble ("الأحد، ٢٠ يونيو
          ٢٠٢٧ · ٠٧:٠٠ م" rendered with the time in the wrong place).
          Each run is isolated, the time stays LTR. */}
      <p className="mt-2 text-sm tracking-wide opacity-80">
        <bdi>{dateStr}</bdi> · <span dir="ltr">{timeStr}</span>
      </p>
      <p className="mt-1 break-words text-sm opacity-70">
        {venueLine(venue, lang)}
      </p>
      {/* v1.5 (P0-2): the reserved-seat box below uses the venue's
          surface, not fixed white — on the Summit Hall's dark
          background, ivory text on a white card read at ~1.4:1. */}
      {guest.mode === "assigned" && seatsSummary ? (
        <div
          className="mt-6 rounded-2xl border p-4 shadow-sm"
          style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
        >
          <p className="font-semibold">{dict.yourReservedSeat}</p>
          <p className="mt-1 text-sm opacity-80">
            {seatsSummary} — {dict.confirmMealOnly}
          </p>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onChooseSeat}
        className="btn-gold mt-8 w-full rounded-full px-6 py-4 text-base font-bold tracking-wide"
      >
        {guest.mode === "assigned" ? dict.confirmYourSeat : dict.chooseYourSeat}
      </button>
      {/* Wave 6 (K3): the decline failure notice — rendered where the
          confirm dialog was, so the guest sees why they are still
          invited instead of a dialog that just closed. */}
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {/* v2.5 (B): "Can't make it" asks first — the first tap arms the
          confirm ("Are you sure?"), the second declines. The armed
          button says so and offers a way back. */}
      {declineArmed ? (
        <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: `${theme.gold}66`, background: theme.surface }}>
          <p className="text-sm font-semibold">{dict.declineConfirmTitle}</p>
          <p className="mt-1 text-xs opacity-70">{dict.declineConfirmBody}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onDecline}
              disabled={busy}
              className="flex-1 rounded-full border px-4 py-2.5 text-sm font-bold"
              style={{ borderColor: theme.burgundy, color: theme.burgundy }}
            >
              {dict.declineConfirmYes}
            </button>
            <button
              type="button"
              onClick={onCancelDecline}
              className="btn-gold flex-1 rounded-full px-4 py-2.5 text-sm font-bold"
            >
              {dict.declineConfirmNo}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onDecline}
          disabled={busy}
          className="mt-4 text-sm underline opacity-70"
        >
          {dict.cantMakeIt}
        </button>
      )}
    </section>
  );
}
