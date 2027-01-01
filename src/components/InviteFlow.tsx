"use client";

/**
 * Guest journey — the shell (Wave 3 split).
 *
 * This file is composition ONLY: it calls useInviteFlow (./invite/
 * useInviteFlow), which owns loading the invitation payload, the
 * 3-second version poll, the hold/confirm/decline/rejoin actions and
 * which step is showing, and renders the step components under
 * ./invite/ from what the hook returns. Each step is one focused
 * component: InviteScreen (the cinematic invitation), HallStep (the
 * twin map), ConfirmStep (confirm + meal), EntryCard (the QR card),
 * ChangeStep (post-confirm seat/meal change), StatusScreens
 * (declined + waiting room), WaitingForApproval, and the early-return
 * screens in InviteFlowStates. A step never fetches: it receives data
 * + callbacks as props.
 *
 * The approved journey: invitation → hall twin → confirm + meal →
 * QR entry card. A VIP/assigned guest skips the map (seat reserved).
 */
import { useEffect, useState } from "react";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import { formatEventDateTime, venueCity, venueName } from "@/lib/i18n-client";
import { noticeForCode } from "@/lib/error-ui";
import { ticketDirectionsUrl } from "./invite/ceremony-logic";
import { useCeremonyFeed } from "./invite/use-ceremony-feed";
import { mixHex } from "@/lib/types";
import InviteScreen from "./invite/InviteScreen";
// Later steps + GuestAsk: lazy chunks (invite/lazy-steps.tsx).
import {
  ChangeStep,
  ConfirmStep,
  EntryCard,
  GuestAsk,
  HallStep,
  scheduleInviteChunkWarmup,
} from "./invite/lazy-steps";
import WaitingForApproval from "./invite/WaitingForApproval";
import { DeclinedScreen, WaitingScreen } from "./invite/StatusScreens";
import {
  ClosedInviteScreen,
  DeletedInviteScreen,
  InvalidLinkScreen,
  RemovedInviteScreen,
  InviteErrorScreen,
  InviteLoadingSkeleton,
} from "./invite/InviteFlowStates";
import { useInviteFlow } from "./invite/useInviteFlow";
import { isHallViewOnly } from "@/lib/shared/persona-defaults";
import { deriveGuestJourney, frameIndexForStep } from "@/lib/shared/guest-journey";

import { storySegments } from "./invite/story-progress";
import identity from "@/components/identity33/identity.module.css";
export { storySegments, storyStepIndex, type StorySegment } from "./invite/story-progress";

export default function InviteFlow({ token }: { token: string }) {
  const flow = useInviteFlow({ token });
  // Slice E: a confirmed hall-view guest looking at the hall again.
  const [hallRevisit, setHallRevisit] = useState(false);
  const {
    dict,
    lang,
    data,
    error,
    deleted,
    linkClosed,
    removed,
    invalidLink,
    step,
    setStep,
    theme,
    // Phase 3 (M3): the journey collapses when the event has no
    // seating — the CTA routes straight to confirm, and the seat
    // change actions are not wired at all.
    hasSeats,
    meal,
    setMeal,
    note,
    setNote,
    answers,
    setAnswers,
    accessRequest,
    setAccessRequest,
    changeSeats,
    changeMeal,
    setChangeMeal,
    changeDone,
    partyComing,
    setPartyComing,
    declineArmed,
    setDeclineArmed,
    busy,
    qrUrl,
    qrFailed,
    notice,
    setNotice,
    pendingRequest,
    declinedRequest,
    setDeclinedRequest,
    waitingDismissed,
    setWaitingDismissed,
    findMyTableLabel,
    setFindMyTableLabel,
    myHeld,
    myBooked,
    myHeldIds,
    holdExpiresAt,
    pendingSeatId,
    shakenSeatId,
    seatLabelOf,
    seatsSummary,
    confirmSeats,
    load,
    holdSeat,
    releaseAndBack,
    confirm,
    decline,
    rejoin,
    toggleChangeSeat,
    submitChange,
    startSeatChange,
    startMealChange,
    onHoldExpired,
  } = flow;

  // Warm reachable lazy chunks after the invitation paints.
  useEffect(() => {
    if (!data || step !== "invite") return;
    return scheduleInviteChunkWarmup(
      hasSeats ||
        isHallViewOnly({
          venueId: data.event.venueId,
          tableCount: data.tables.length,
        }),
    );
  }, [data, step, hasSeats]);

  const { ceremonyFeed, acceptCeremonyFeed } = useCeremonyFeed(
    step, data?.event.id ?? null,
  );

  if (deleted) {
    return <DeletedInviteScreen eventName={deleted.eventName} />;
  }
  if (linkClosed) {
    return <ClosedInviteScreen />;
  }
  if (invalidLink) {
    return <InvalidLinkScreen />;
  }
  if (removed) {
    return (
      <RemovedInviteScreen
        eventName={removed.eventName}
        guestName={removed.guestName}
      />
    );
  }
  if (error && !data) {
    // B-INVITE add-on + L-02 / S-27: the failed load offers "Try again"
    // (dict.tryAgain), re-running the invite load in place — no full
    // page reload, no lost place. The button only renders because
    // onRetry is passed.
    return <InviteErrorScreen error={error} onRetry={() => void load()} />;
  }
  if (!data || !theme) {
    // L-02 / S-27: same wiring for the skeleton's own 10 s timeout
    // — when the payload has not arrived, the skeleton becomes the
    // error state with the same working retry.
    return <InviteLoadingSkeleton onRetry={() => void load()} />;
  }

  const { guest, event, venue } = data;
  // Persona-true hall view (Shady 2026-12-14): venue set, zero
  // tables (seating off) — guests see the hall shape + 3D and pick
  // nothing; confirmation follows the look. Data decides, never
  // the type label.
  const hallViewOnly = isHallViewOnly({
    venueId: event.venueId,
    tableCount: data.tables.length,
  });
  const journey = deriveGuestJourney({
    eventType: event.eventType,
    venueId: event.venueId,
    tableCount: data.tables.length,
    mealCount: event.mealOptions.length,
    doorMode: event.doorMode,
    hasChosenSeat: myBooked.length > 0 || myHeld.length > 0,
  });

  return (
    <main
      className={`min-h-screen ${identity.scope}`}
      style={{
        background: theme.bg,
        color: theme.ink,
        // O5 (D5 as revised): the brand accent takes gold's place
        // in the same spots — the fixed --brand-gold token drives
        // the CTA fill, the .btn-primary borders and the focus rings,
        // which no theme object reaches. Scoped to this flow, and
        // only when an accent applies: without one the token stays
        // the global gold and nothing changes (venue themes already
        // vary gold, the CTA never followed them).
        ...(data.organizer?.accent
          ? {
              "--brand-gold": theme.gold,
              "--brand-gold-light": mixHex(theme.gold, "#FFFFFF", 0.15),
            } as React.CSSProperties
          : {}),
      }}
    >
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            {/* Sealed invite step: the ritual is the screen — no
                app chrome above the seal. Language stays (a guest
                must always be able to read); theme returns with
                the working steps. */}
            {step !== "invite" && <ThemeToggle />}
            <LanguageToggle />
          </div>
        </div>

        {/* B-INVITE: the 4-segment story progress bar on every
            working frame — the guest always knows which frame they
            are on. Never above the sealed invitation: progress
            segments are app chrome over the ritual. */}
        {step !== "invite" && (() => {
          const current = frameIndexForStep(journey.frames, step);
          return (
            <div
              className="night-progress"
              role="progressbar"
              aria-valuenow={current + 1}
              aria-valuemin={1}
              aria-valuemax={journey.frames.length}
              aria-label={dict.storyProgress
                .replace("{n}", String(current + 1))
                .replace("{total}", String(journey.frames.length))}
              style={
                {
                  "--night-track": `${theme.ink}33`,
                } as React.CSSProperties
              }
            >
              {storySegments(step, journey.frames).map((s, i) => (
                <i key={i} className={s === "filled" ? "on" : s === "half" ? "half" : ""} />
              ))}
            </div>
          );
        })()}

        {step === "invite" && (
          <InviteScreen
            event={event}
            venue={venue}
            guest={guest}
            seatsSummary={seatsSummary}
            theme={theme}
            // O5: the effective organizer identity — the invitation
            // renders the host line from this, or nothing when null.
            organizer={data.organizer}
            onCeremonyFeed={(feed) => acceptCeremonyFeed(event.id, feed)}
            busy={busy}
            declineArmed={declineArmed}
            notice={notice}
            onCancelDecline={() => setDeclineArmed(false)}
            onChooseSeat={() =>
              // Phase 3 (M3): a seatless event goes straight to
              // confirmation — there is no map to pick from. Hall
              // view is the exception: the look comes first, then
              // confirmation. (A VIP whose reserved seats cover the
              // party still skips the map, as before.)
              setStep(
                hallViewOnly
                  ? "map"
                  : !hasSeats ||
                      (guest.mode === "assigned" &&
                        myBooked.length >= guest.partySize)
                    ? "confirm"
                    : "map",
              )
            }
            hasSeating={hasSeats}
            hallViewOnly={hallViewOnly}
            tables={data.tables}
            focusTableLabel={myBooked[0]?.tableLabel ?? myHeld[0]?.tableLabel ?? null}
            mySeatIds={new Set([...myBooked, ...myHeld].map((s) => s.id))}
            // Step 5 (D4): the demo invitation carries the "start
            // from this setup" footer. The canonical id is
            // DEMO_EVENT_ID in src/lib/host-auth.ts, but that module
            // is server-only (node:crypto + the db layer), so this
            // client component compares against the same public URL
            // slug — the value is the demo's fixed event id.
            isDemo={event.id === "demo-meridian-labs-annual-dinner"}
            demoDuplicateHref={`/events/${event.id}/duplicate`}
            onDecline={decline}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {/* Phase 3 (M3): the map step needs a venue — a seatless
            guest never reaches it (the CTA routes straight to
            confirm), so the narrowing is behaviour-neutral for
            seated events and type-honest for seatless ones. */}
        {step === "map" &&
          venue &&
          (pendingRequest && !waitingDismissed ? (
            <WaitingForApproval
              request={pendingRequest}
              approvalExpectation={event.approvalExpectation}
              deadlineLabel={
                event.numbersDeadline
                  ? formatEventDateTime(new Date(event.numbersDeadline), lang)
                  : null
              }
              theme={theme}
              onBackToMap={() => setWaitingDismissed(true)}
            />
          ) : (
            <>
              {declinedRequest && (
                <div
                  className="rise mt-4 rounded-2xl border p-4 text-center"
                  style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
                >
                  <p className="font-semibold">
                    {dict.waitingDeclined.replace(
                      "{seat}",
                      dict.waitingSeat
                        .replace("{table}", declinedRequest.tableLabel)
                        .replace("{seat}", declinedRequest.seatLabel),
                    )}
                  </p>
                  {declinedRequest.reason && (
                    <p className="mt-1 text-sm opacity-80">
                      {declinedRequest.reason === "numbers deadline passed"
                        ? dict.dialDeadlinePassedGuest
                        : declinedRequest.reason}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeclinedRequest(null)}
                    className="mt-3 rounded-full border px-4 py-2 text-sm font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                  >
                    {dict.waitingBackToMap}
                  </button>
                </div>
              )}
              {/* Bundle root fix (CI513): the hall-view preview
                  tables are derived inside the lazy HallStep, not
                  here — importing venue-layout in this first-load
                  module dragged the whole layout-generation graph
                  (builder/validation strings) into every guest's
                  first download, hall or no hall. */}
              <HallStep
                tables={data.tables}
                viewOnly={hallViewOnly}
                lookOnly={Boolean(findMyTableLabel) || hallRevisit}
                venue={venue}
                theme={theme}
                myHeld={myHeld}
                myHeldIds={myHeldIds}
                holdExpiresAt={holdExpiresAt}
                partySize={guest.partySize}
                bookedCount={myBooked.length}
                seatLabelOf={seatLabelOf}
                notice={notice}
                pendingSeatId={pendingSeatId}
                shakenSeatId={shakenSeatId}
                onSeatClick={(seat) => {
                  // v2.8 Wave 2 (§e.1): "Find my table" opens the map
                  // to LOOK — a confirmed guest viewing their table
                  // must not start a new pick by tapping.
                  if (findMyTableLabel) return;
                  setDeclinedRequest(null);
                  holdSeat(seat);
                }}
                onConfirm={() => {
                  if (hallRevisit) {
                    setHallRevisit(false);
                    setStep("card");
                    return;
                  }
                  setStep("confirm");
                }}
                onBack={() => {
                  if (findMyTableLabel || hallRevisit) {
                    setFindMyTableLabel(null);
                    setHallRevisit(false);
                    setStep("card");
                    return;
                  }
                  setStep("invite");
                }}
                onHoldExpired={onHoldExpired}
                onDismissNotice={() => setNotice(null)}
                recovery={
                  hallViewOnly
                    ? undefined
                    : {
                        waitlisted: Boolean(guest.waitlistAt),
                  onJoinWaitlist: () => {
                    void fetch(`/api/invite/${token}/waitlist`, { method: "POST" })
                      .then(async (res) => {
                        const d = await res.json().catch(() => null) as
                          { waitlistAt?: unknown } | null;
                        if (!res.ok || typeof d?.waitlistAt !== "string") {
                          setNotice(noticeForCode(dict, undefined, res.ok ? 0 : res.status));
                        }
                        await load();
                      })
                      .catch(() => {
                        setNotice(noticeForCode(dict, undefined, 0));
                        void load();
                      });
                  },
                  onCheckAgain: () => { setNotice(null); void load(); },
                }}
                approvalMode={event.pickMode === "approval" && !findMyTableLabel}
                initialZoomTableLabel={findMyTableLabel}
              />
            </>
          ))}

        {step === "confirm" && (
          <ConfirmStep
            event={event}
            guest={guest}
            theme={theme}
            seatsSummary={confirmSeats}
            holdExpiresAt={holdExpiresAt}
            heldCount={myHeld.length + myBooked.length}
            tables={data.tables}
            features={venue?.features}
            myHeldIds={myHeldIds}
            focusTableLabel={
              myHeld[0]?.tableLabel ?? myBooked[0]?.tableLabel ?? null
            }
            meal={meal}
            note={note}
            busy={busy}
            notice={notice}
            answers={answers}
            partyComing={partyComing}
            accessRequest={accessRequest}
            onAnswers={setAnswers}
            onAccessRequest={setAccessRequest}
            onPartyComing={setPartyComing}
            onMeal={setMeal}
            onNote={setNote}
            onConfirm={confirm}
            onChangeSeat={releaseAndBack}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
            hasSeating={hasSeats}
          />
        )}

        {step === "card" && (
          <>
            {changeDone && (
              <p className="mt-4 rounded-2xl border p-3 text-center text-sm font-semibold" style={{ borderColor: `${theme.gold}66`, background: theme.surface }}>
                {changeDone}
              </p>
            )}
            <EntryCard
              guest={guest}
              event={event}
              venue={venue}
              theme={theme}
              // O5: the same effective identity as the invitation —
              // the entry card renders the host line under the event
              // identity, in the same order, or nothing when null.
              organizer={data.organizer}
              directionsUrl={ticketDirectionsUrl({
                mapsUrl: ceremonyFeed?.mapsUrl,
                mapQuery: ceremonyFeed?.mapQuery,
                showMap: ceremonyFeed?.showMap,
                hiddenSections: ceremonyFeed?.hiddenSections,
                venueId: venue?.id ?? null,
                venueName: venue ? venueName(venue, lang) : null,
                venueCity: venue ? venueCity(venue, lang) : null,
              })}
              seatsSummary={seatsSummary}
              qrUrl={qrUrl}
              qrFailed={qrFailed}
              token={token}
              // M7-FIX (D1): the door line under the card is gated on
              // seating — the authoritative hasSeating(event, tables).
              hasSeating={hasSeats}
              // Phase 3 (M3): change flows hide for seatless events
              // except the meal-only change — there is no seat to
              // change and no map to find it on. The meal change
              // hides too when the event has no meals.
              onChangeSeat={hasSeats ? startSeatChange : undefined}
              onChangeMeal={event.mealOptions.length > 0 ? startMealChange : undefined}
              onWithdraw={guest.status === "ARRIVED" ? undefined : decline}
              withdrawArmed={declineArmed} withdrawBusy={busy} onCancelWithdraw={() => setDeclineArmed(false)}
              onSeeHallAgain={
                journey.cardHallOffer === "see-hall-again"
                  ? () => {
                      setHallRevisit(true);
                      setStep("map");
                    }
                  : undefined
              }
              onFindMyTable={
                hasSeats
                  ? () => {
                      // v2.8 Wave 2 (§e.1): open the map zoomed to the
                      // guest's table.
                      const first = myBooked[0];
                      setFindMyTableLabel(first?.tableLabel ?? null);
                      setStep("map");
                    }
                  : undefined
              }
            />
          </>
        )}

        {/* Phase 3 (M3): the seat-change map needs a venue too — a
            seatless guest never starts a seat change (the card does
            not wire it), so this narrowing is behaviour-neutral. */}
        {step === "change-map" && venue && (
          <HallStep
            tables={data.tables}
            venue={venue}
            theme={theme}
            myHeld={changeSeats}
            myHeldIds={new Set(changeSeats.map((x) => x.id))}
            holdExpiresAt={null}
            partySize={guest.partySize}
            bookedCount={0}
            seatLabelOf={seatLabelOf}
            notice={notice}
            onSeatClick={toggleChangeSeat}
            onConfirm={() => setStep("change-confirm")}
            onBack={() => setStep("card")}
            onHoldExpired={onHoldExpired}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {(step === "change-confirm" || step === "change-meal") && (
          <ChangeStep
            step={step}
            event={event}
            theme={theme}
            changeSeats={changeSeats}
            changeMeal={changeMeal}
            notice={notice}
            busy={busy}
            seatLabelOf={seatLabelOf}
            onChangeMeal={setChangeMeal}
            onSubmit={submitChange}
            onCancel={() => setStep("card")}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "declined" && (
          <DeclinedScreen
            guestName={guest.name}
            event={event}
            venue={venue}
            theme={theme}
            busy={busy}
            notice={notice}
            onRejoin={rejoin}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "waiting" && (
          <WaitingScreen
            event={event} venue={venue} guest={guest}
            busy={busy} declineArmed={declineArmed} notice={notice}
            onDecline={decline}
            onCancelDecline={() => setDeclineArmed(false)}
            onDismissNotice={() => setNotice(null)}
            token={token}
            theme={theme}
          />
        )}

        {(step === "invite" || step === "card" || step === "waiting") && (
          <GuestAsk token={token} status={guest.status}
            hasSeat={hasSeats} hasMeal={event.mealOptions.length > 0}
            theme={theme} />
        )}

      </div>
    </main>
  );
}
