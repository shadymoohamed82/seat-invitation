"use client";

/**
 * Guest journey, step 3 — confirm + meal.
 * The held seat (or the VIP's reserved seat), the hold timer, meal
 * cards (shown in the guest's language — the host's Arabic meal names
 * when set), an optional note, and the confirm button. The button is
 * disabled until a meal is picked, and the line under it says why —
 * a disabled button must never leave the guest wondering.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, HoldTimer, PendingSpinner } from "@/components/ui";
import Hall3DView from "../hall3d/Hall3DView";
import { formatPartyEcho, mealDisplayName } from "@/lib/i18n-client";
import { hasWebGL } from "@/lib/shared/webgl";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { PlateIcon } from "@/components/icons";
import type { Event, Guest, HallFeature, TableWithSeats, VenueTheme } from "@/lib/types";
import type { MapNotice } from "./HallStep";
import { worldCtaStyle } from "./world-cta";
import { formatCeremonyDate } from "./ceremony-logic";

export default function ConfirmStep({
  event,
  guest,
  theme,
  seatsSummary,
  holdExpiresAt,
  heldCount,
  tables,
  features,
  myHeldIds,
  focusTableLabel,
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
  hasSeating,
}: {
  event: Event;
  guest: Guest;
  theme: VenueTheme;
  seatsSummary: string;
  holdExpiresAt: string | null;
  /** Held + already-booked seats for this guest (v2.5, A2). */
  heldCount: number;
  /** The hall's tables — the 3D view renders them (DF-77). */
  tables: TableWithSeats[];
  /** Venue features — 3D draws the same truth as 2D (A1). */
  features?: HallFeature[] | null;
  /** The guest's own held seats — 3D's "Find my table" focuses them. */
  myHeldIds: Set<string>;
  /** The held/reserved table 3D opens focused on (DF-77). */
  focusTableLabel: string | null;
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
  /**
   * Phase 3 (M3): false for a seatless event — no seat summary, no
   * 3D view, no shortfall selector, no seat change; the meal section
   * shows only when the event HAS meals, and the button confirms
   * attendance instead of a booking.
   */
  hasSeating: boolean;
}) {
  const { dict, lang } = useLang();
  // DF-77: a party-of-1 guest never sees the map step's hold card —
  // one tap holds their only seat and auto-advances here — so the
  // confirm step carries the same "See my table in 3D" button the
  // hold card has. Availability is the same canvas probe SeatMap
  // runs (src/lib/webgl.ts), as a lazy initializer: the value is
  // known at first paint, so a WebGL-less device never sees the
  // button flash in and out, and the reason line shows in its place
  // exactly as on the map step. The 3D view itself is unchanged
  // (Hall3DView: 15 s timeout + retry, reduced-motion camera jump).
  // While the guest is in 3D the meal form hides — its state lives
  // in the flow hook, so nothing picked is lost — and the held seat
  // + timer stay visible above the scene, exactly as the hold card
  // stays visible under 3D on the map step.
  const [show3D, setShow3D] = useState(false);
  const [threeDAvailable] = useState(() => hasWebGL());
  const [threeDFailed, setThreeDFailed] = useState(false);
  const threeDOpen = threeDAvailable && !threeDFailed;
  // v2.5 (A2): fewer seats held than the invitation covers — the
  // guest says how many are actually coming instead of silently
  // confirming a half-party. The server refuses a shortfall without
  // this declaration, so the choice happens here, before confirming.
  // Phase 3 (M3): a seatless guest holds no seats by design — there
  // is no shortfall to declare.
  const shortfall = hasSeating && heldCount < guest.partySize;
  // Phase 3 (M3): the meal section (and the meal requirement) exist
  // only when the event HAS meals. With mealOptions [] the guest
  // just confirms attendance.
  const hasMeals = event.mealOptions.length > 0;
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
  // Persona-true (Shady 2026-12-14): confirmation-only wedding —
  // the line promises a simple confirmation, no QR, nothing to
  // show; every other shape keeps its door line exactly.
  const doorLine = isSimpleConfirmation({
    eventType: event.eventType,
    doorMode: event.doorMode,
    hasSeating,
    mealCount: event.mealOptions.length,
  })
    ? dict.confirmSimple
    : event.doorMode === "name-list"
      ? dict.confirmDoorNameList
      : dict.confirmDoorQr;
  // D13 (market readiness): the access options depend on seating —
  // a seatless guest is never asked about sitting near the entrance.
  const accessOptions: ReadonlyArray<readonly ["entrance" | "step-free" | null, string]> =
    hasSeating
      ? [
          [null, dict.accessNone],
          ["entrance", dict.accessEntrance],
          ["step-free", dict.accessStepFree],
        ]
      : [
          [null, dict.accessNoneSeatless],
          ["step-free", dict.accessStepFree],
        ];

  return (
    <section className="mt-4 pb-44" data-chapter="reply" data-confirm-world={event.eventType}
      style={{ "--guest-top": "7.5rem" } as React.CSSProperties}>
      <p className="eyebrow text-center" style={{ color: theme.muted }}>
        {dict.almostThere}
      </p>
      <span aria-hidden className="mx-auto mt-3 block h-[3px] w-24 rounded-full" style={{ background: `linear-gradient(to right, ${theme.gold}33, ${theme.gold})` }} />
      <h2 className="font-extrabold tracking-tight mt-2 text-center text-3xl">
        {hasSeating ? dict.confirmYourSeat : dict.confirmAttendance}
      </h2>
      <p data-addressee dir="auto" className="mt-2 break-words text-center text-lg font-bold [overflow-wrap:anywhere]">
        {dict.ceremonyForGuest.replace("{name}", guest.name)}
      </p>
      {/* In-world continuity: the occasion + its one date format
          ride into the reply, so confirming never feels like
          leaving the invitation for a form. */}
      <p className="mt-1 text-center text-sm font-semibold" style={{ color: theme.muted }}>
        <bdi dir="auto">{event.name}</bdi>
        {" · "}
        <bdi>{formatCeremonyDate(new Date(event.date), lang === "ar" ? "ar-EG" : "en-US")}</bdi>
      </p>
      {notice && (
        <ErrorNotice
          title={notice.title}
          reason={notice.reason}
          action={notice.action}
          onDismiss={onDismissNotice}
        />
      )}
      {show3D ? (
        <div className="mt-6">
          <p className="text-center font-semibold">{seatsSummary}</p>
          {holdExpiresAt && guest.mode !== "assigned" && (
            <p className="mt-1 text-center text-sm">
              <HoldTimer expiresAt={holdExpiresAt} onExpire={onHoldExpired} />
            </p>
          )}
          <div className="mt-4">
            <Hall3DView
              tables={tables}
              features={features}
              theme={theme}
              mySeatIds={myHeldIds}
              initialFocusLabel={focusTableLabel}
              backLabel={dict.backToConfirm}
              onBackToMap={() => setShow3D(false)}
              onLoadFailed={() => {
                setThreeDFailed(true);
                setShow3D(false);
              }}
            />
          </div>
        </div>
      ) : (
      <div className="mt-6 border p-5" style={{
        background: theme.surface, color: theme.ink,
        borderColor: `${theme.gold}59`,
        borderRadius: event.eventType === "graduation" ? 6 : event.eventType === "engagement" ? 24 : 16,
        boxShadow: "0 18px 44px -28px rgba(40,30,18,.45)",
      }}>
        {/* v1.5 (P0-2): the card and the note field use the venue's
            surface, not fixed white — see InviteScreen for why.
            Phase 3 (M3): a seatless guest has no seat summary, no
            hold timer and no 3D view — the card starts at the meal
            section (or the questions, when there are no meals). */}
        {hasSeating && (
          <>
            <p className="font-semibold">{seatsSummary}</p>
            {holdExpiresAt && guest.mode !== "assigned" && (
              <p className="mt-1 text-sm">
                <HoldTimer expiresAt={holdExpiresAt} onExpire={onHoldExpired} />
              </p>
            )}
          </>
        )}
        {/* DF-77: the "my table in 3D" offer — the same button the
            hold card carries on the map step, in the same style.
            A party-of-1 guest arrives here without ever seeing the
            hold card, so this is their only way into 3D. When 3D
            cannot run, the reason line shows in its place (the same
            copy as the map step) and a failed load offers Retry. */}
        {hasSeating && (threeDOpen ? (
          <button
            type="button"
            onClick={() => setShow3D(true)}
            className="btn-secondary mt-4 flex min-h-11 w-full items-center justify-center gap-2 px-6 py-3.5 text-sm"
          >
            {dict.viewMyTable3D}
          </button>
        ) : (
          <p className="chrome-ink-2 mt-4 text-center text-sm leading-relaxed">
            {!threeDAvailable ? (
              dict.threeDUnavailable
            ) : (
              <>
                {dict.threeDLoadFailed}{" "}
                <button
                  type="button"
                  onClick={() => setThreeDFailed(false)}
                  className="inline-flex min-h-11 items-center px-2 font-bold underline underline-offset-4"
                >
                  {dict.tryAgain}
                </button>
              </>
            )}
          </p>
        ))}
        {shortfall && (
          <div className="chrome-border mt-4 rounded-xl border p-4">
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
                className="field mt-2 min-h-11 w-full px-4 py-3 text-base"
              >
                {comingOptions.map((n) => (
                  <option key={n} value={n}>
                    {n} — {formatPartyEcho(n, lang)}
                  </option>
                ))}
              </select>
            </label>
            <p className="chrome-ink-2 mt-2 text-sm leading-relaxed">{dict.comingCountHint}</p>
          </div>
        )}
        {/* Phase 3 (M3): the meal section exists only when the event
            HAS meals — with mealOptions [] there is nothing to pick
            and the button below is never meal-gated. */}
        {hasMeals && (
          <>
            <h3 className="mt-6 font-extrabold tracking-tight text-xl">{dict.chooseYourMeal}</h3>
            <div className="mt-4 grid grid-cols-2 gap-4" role="group" aria-label={dict.chooseYourMeal} aria-describedby={hasMeals && !meal ? "meal-required-hint" : undefined}>
              {event.mealOptions.map((m) => (
                // Meal picker: plate mark, chrome selected state
                // (ink border + vivid tint + vivid check — selected
                // never wears the primary fill), so the pick reads
                // as a pick without competing with Confirm.
                <button
                  key={m}
                  type="button"
                  onClick={() => onMeal(m)}
                  aria-pressed={meal === m}
                  className="chrome-border relative min-h-11 break-words rounded-2xl border-2 p-4 text-center font-semibold transition [overflow-wrap:anywhere]"
                  style={
                    meal === m
                      ? {
                          borderColor: "var(--chrome-ink)",
                          background: `color-mix(in srgb, ${theme.gold} 22%, ${theme.surface})`,
                        }
                      : undefined
                  }
                >
                  <span className="mb-2 block">
                    <PlateIcon className="mx-auto h-7 w-7" />
                  </span>
                  {meal === m && (
                    <span
                      className="absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold"
                      style={{ background: theme.ink, color: theme.surface }}
                      aria-hidden
                    >
                      ✓
                    </span>
                  )}
                  {mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang)}
                </button>
              ))}
            </div>
          </>
        )}
        {/* v2.5 (A4): the host's custom questions — saved in Settings
            for years, never shown to the guest until now. */}
        {event.customQuestions.length > 0 && (
          <div className="mt-6">
            <h3 className="font-extrabold tracking-tight text-xl">{dict.hostQuestionsTitle}</h3>
            {event.customQuestions.map((q) => (
              <label key={q} className="mt-4 block">
                <span className="text-sm font-semibold">{q}</span>
                <input
                  value={answers[q] ?? ""}
                  onChange={(e) =>
                    onAnswers({ ...answers, [q]: e.target.value })
                  }
                  maxLength={200}
                  className="field mt-2 min-h-11 w-full px-4 py-3 text-base"
                />
              </label>
            ))}
          </div>
        )}
        {/* v2.6 (P0-4): the access need is a structured CHOICE —
            near the entrance or step-free — not a note the host has
            to notice. It is stored on the guest and shown on the
            dashboard as a flag; suggestions seat them accordingly.
            D13 (market readiness): on a seatless event there is no
            seat to sit near the entrance — so the question is
            reworded to step-free access only, and the "near the
            entrance" option hides. The data is still useful to the
            host; only the wording didn't fit. */}
        <details className="mt-6">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-bold [&::-webkit-details-marker]:hidden">
            {dict.accessRequestLabel}
            <span aria-hidden="true" className="ms-1">⌄</span>
          </summary>
          <div className="mt-2">
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
            {hasSeating ? dict.accessChoiceTitle : dict.accessChoiceTitleSeatless}
          </p>
          <div className="mt-3 space-y-2">
            {accessOptions.map(([value, label]) => (
              <label
                key={String(value)}
                className="chrome-border flex min-h-11 items-center gap-2 rounded-xl border-2 p-3 text-sm font-semibold"
                style={
                  accessRequest === value
                    ? {
                        borderColor: "var(--chrome-ink)",
                        background: `color-mix(in srgb, ${theme.gold} 22%, ${theme.surface})`,
                      }
                    : undefined
                }
              >
                <input
                  type="radio"
                  className="h-5 w-5 shrink-0"
                  name="access-request"
                  checked={accessRequest === value}
                  onChange={() => onAccessRequest(value)}
                />
                {label}
              </label>
            ))}
          </div>
          </div>
        </details>
        <label className="mt-4 block">
          <span className="text-sm font-semibold">{dict.anythingWeShouldKnow}</span>
          <input
            value={note}
            onChange={(e) => onNote(e.target.value)}
            maxLength={280}
            className="field mt-2 min-h-11 w-full px-4 py-3 text-base"
          />
        </label>
        {/* Door mode (§2): what the night will ask at the door —
            read before the guest taps confirm. */}
        <div data-sticky-reply className="fixed inset-x-4 z-30 mx-auto max-w-md rounded-3xl p-3" style={{ background: theme.surface, color: theme.ink, boxShadow: `0 0 0 1px ${theme.gold}59, 0 18px 44px -20px rgba(40,30,18,.5)`, bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        <p className="text-center text-sm leading-relaxed" style={{ color: theme.muted }}>{doorLine}</p>
        <button
          type="button"
          onClick={onConfirm}
          // Phase 3 (M3): the meal gates the button only when the
          // event HAS meals. A seatless, meal-less guest confirms
          // attendance with the button enabled from the start.
          disabled={busy || (hasMeals && !meal)}
          aria-busy={busy}
          className={`mt-3 min-h-14 w-full rounded-full px-6 py-3.5 text-base font-bold ${busy ? "btn-shimmer" : "disabled:opacity-50"}`} style={worldCtaStyle(theme)}
        >
          {busy ? (
            <span className="inline-flex items-center justify-center gap-2">
              <PendingSpinner />
              {hasSeating ? dict.pendingConfirmingSeat : dict.pendingConfirmingAttendance}
            </span>
          ) : hasSeating ? (
            dict.confirmBooking
          ) : (
            dict.confirmAttendance
          )}
        </button>
        {/* A disabled button must say why (v1.2 — P1-4): without a
            meal picked the button is grey and the guest is told what
            is missing, instead of wondering why it won't press.
            Phase 3 (M3): only when meals exist — with no meals the
            button is never meal-disabled. */}
        {hasMeals && !meal && !busy && (
          <p id="meal-required-hint" className="chrome-ink-2 mt-2 text-center text-sm">{dict.pickMealFirst}</p>
        )}
        {/* Phase 3 (M3): no seat to change on a seatless event. */}
        {hasSeating && guest.mode !== "assigned" && (
          <button
            type="button"
            onClick={onChangeSeat}
            className="chrome-ink-2 mt-2 flex min-h-11 w-full items-center justify-center text-sm font-semibold underline underline-offset-4"
          >
            {dict.changeSeat}
          </button>
        )}
        </div>
      </div>
      )}
    </section>
  );
}
