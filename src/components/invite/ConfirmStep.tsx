"use client";

/**
 * Guest journey, step 3 — confirm + meal.
 * The held seat (or the VIP's reserved seat), the hold timer, meal
 * cards (shown in the guest's language — the host's Arabic meal names
 * when set), an optional note, and the confirm button. The button is
 * disabled until a meal is picked, and the line under it says why —
 * a disabled button must never leave the guest wondering.
 */
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, HoldTimer, PendingSpinner } from "@/components/ui";
import { mealDisplayName } from "@/lib/i18n-client";
import type { Event, Guest, VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";

export default function ConfirmStep({
  event,
  guest,
  theme,
  seatsSummary,
  holdExpiresAt,
  heldCount,
  meal,
  note,
  busy,
  notice,
  answers,
  partyComing,
  accessRequest,
  onAnswers,
  onPartyComing,
  onMeal,
  onNote,
  onAccessRequest,
  onConfirm,
  onChangeSeat,
  onHoldExpired,
  onDismissNotice,
}: {
  event: Event;
  guest: Guest;
  theme: VenueTheme;
  seatsSummary: string;
  holdExpiresAt: string | null;
  /** Held + already-booked seats for this guest (v2.5, A2). */
  heldCount: number;
  meal: string | null;
  note: string;
  busy: boolean;
  notice: MapNotice | null;
  /** The host's custom questions, answered here (v2.5, A4). */
  answers: Record<string, string>;
  /** How many of the party are coming, when fewer than invited. */
  partyComing: number | null;
  /** Structured access request — a choice, not a note (v2.6, P0-4). */
  accessRequest: "entrance" | "step-free" | null;
  onAnswers: (answers: Record<string, string>) => void;
  onPartyComing: (n: number | null) => void;
  onMeal: (meal: string) => void;
  onNote: (note: string) => void;
  onAccessRequest: (a: "entrance" | "step-free" | null) => void;
  onConfirm: () => void;
  onChangeSeat: () => void;
  onHoldExpired: () => void;
  onDismissNotice: () => void;
}) {
  const { dict, lang } = useLang();
  // v2.5 (A2): fewer seats held than the invitation covers — the
  // guest says how many are actually coming instead of silently
  // confirming a half-party. The server refuses a shortfall without
  // this declaration, so the choice happens here, before confirming.
  const shortfall = heldCount < guest.partySize;
  const comingOptions = Array.from(
    { length: guest.partySize - heldCount },
    (_, i) => heldCount + i,
  );
  // Door mode (full-team round, Phase 2, design-door-mode §2): the
  // confirm-screen line that sets the guest's expectation for the
  // door — QR to show, or just their name. The field is
  // `event.doorMode: "qr" | "name-list"` on the public payload
  // (default 'qr'; the server coerces anything else to 'qr'). The
  // check below still defaults to the QR line for anything that is
  // not exactly 'name-list', so a stale payload that never carried
  // the field shows the safe line, never a blank. The line sits
  // above the button so the guest reads it before confirming, not
  // after.
  const doorLine =
    event.doorMode === "name-list"
      ? dict.confirmDoorNameList
      : dict.confirmDoorQr;

  return (
    <section className="rise mt-4">
      <p className="eyebrow text-center" style={{ color: theme.gold }}>
        {dict.almostThere}
      </p>
      <h2 className="font-serif mt-2 text-center text-3xl font-semibold">
        {dict.confirmYourSeat}
      </h2>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {/* v1.5 (P0-2): the card and the note field use the venue's
          surface, not fixed white — see InviteScreen for why. */}
      <div className="mt-6 rounded-2xl border p-6 shadow-md" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
        <p className="font-semibold">{seatsSummary}</p>
        {holdExpiresAt && guest.mode !== "assigned" && (
          <p className="mt-1 text-sm">
            <HoldTimer expiresAt={holdExpiresAt} onExpire={onHoldExpired} />
          </p>
        )}
        {shortfall && (
          <div className="mt-4 rounded-xl border p-4" style={{ borderColor: `${theme.gold}66` }}>
            <p className="text-sm font-semibold">
              {dict.partyShortfallTitle
                .replace("{held}", String(heldCount))
                .replace("{party}", String(guest.partySize))}
            </p>
            <label className="mt-3 block">
              <span className="text-sm font-semibold">{dict.comingCountLabel}</span>
              <select
                value={partyComing ?? heldCount}
                onChange={(e) => onPartyComing(Number(e.target.value))}
                className="mt-2 w-full rounded-xl border px-4 py-3"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                {comingOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-2 text-xs opacity-70">{dict.comingCountHint}</p>
          </div>
        )}
        <h3 className="mt-6 font-serif text-xl font-semibold">{dict.chooseYourMeal}</h3>
        <div className="mt-4 grid grid-cols-2 gap-4">
          {event.mealOptions.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMeal(m)}
              className="rounded-2xl border-2 p-4 text-center font-semibold transition hover:shadow-md"
              style={{
                borderColor: meal === m ? theme.gold : `${theme.gold}44`,
                background: meal === m ? `${theme.gold}22` : "transparent",
              }}
            >
              {mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang)}
            </button>
          ))}
        </div>
        {/* v2.5 (A4): the host's custom questions — saved in Settings
            for years, never shown to the guest until now. */}
        {event.customQuestions.length > 0 && (
          <div className="mt-6">
            <h3 className="font-serif text-xl font-semibold">{dict.hostQuestionsTitle}</h3>
            {event.customQuestions.map((q) => (
              <label key={q} className="mt-4 block">
                <span className="text-sm font-semibold">{q}</span>
                <input
                  value={answers[q] ?? ""}
                  onChange={(e) =>
                    onAnswers({ ...answers, [q]: e.target.value })
                  }
                  maxLength={200}
                  className="mt-2 w-full rounded-xl border px-4 py-3"
                  style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                />
              </label>
            ))}
          </div>
        )}
        {/* v2.6 (P0-4): the access need is a structured CHOICE —
            near the entrance or step-free — not a note the host has
            to notice. It is stored on the guest and shown on the
            dashboard as a flag; suggestions seat them accordingly. */}
        <div className="mt-6">
          <h3 className="font-serif text-xl font-semibold">{dict.accessRequestLabel}</h3>
          <p className="mt-1 text-sm opacity-70">{dict.accessChoiceTitle}</p>
          <div className="mt-3 space-y-2">
            {(
              [
                [null, dict.accessNone],
                ["entrance", dict.accessEntrance],
                ["step-free", dict.accessStepFree],
              ] as const
            ).map(([value, label]) => (
              <label
                key={String(value)}
                className="flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold"
                style={{
                  borderColor: accessRequest === value ? theme.gold : `${theme.gold}44`,
                  background: accessRequest === value ? `${theme.gold}22` : "transparent",
                }}
              >
                <input
                  type="radio"
                  name="access-request"
                  checked={accessRequest === value}
                  onChange={() => onAccessRequest(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <label className="mt-4 block">
          <span className="text-sm font-semibold">{dict.anythingWeShouldKnow}</span>
          <input
            value={note}
            onChange={(e) => onNote(e.target.value)}
            maxLength={280}
            className="mt-2 w-full rounded-xl border px-4 py-3"
            style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
          />
        </label>
        {/* Door mode (§2): what the night will ask at the door —
            read before the guest taps confirm. */}
        <p className="mt-6 text-center text-sm opacity-70">{doorLine}</p>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || !meal}
          aria-busy={busy}
          className={`btn-gold mt-6 w-full rounded-full px-6 py-3.5 text-sm font-bold ${busy ? "btn-shimmer" : "disabled:opacity-50"}`}
        >
          {busy ? (
            <span className="inline-flex items-center justify-center gap-2">
              <PendingSpinner />
              {dict.pendingConfirmingSeat}
            </span>
          ) : (
            dict.confirmBooking
          )}
        </button>
        {/* A disabled button must say why (v1.2 — P1-4): without a
            meal picked the button is grey and the guest is told what
            is missing, instead of wondering why it won't press. */}
        {!meal && !busy && (
          <p className="mt-2 text-center text-sm opacity-70">{dict.pickMealFirst}</p>
        )}
        {guest.mode !== "assigned" && (
          <button
            type="button"
            onClick={onChangeSeat}
            className="mt-4 w-full text-sm underline opacity-70"
          >
            {dict.changeSeat}
          </button>
        )}
      </div>
    </section>
  );
}
