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
 * The approved journey, in order: invitation → hall twin → confirm +
 * meal → QR entry card. A VIP/assigned guest skips the map: their seat
 * is reserved, they only confirm + choose a meal.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import { formatEventDateTime } from "@/lib/i18n-client";
import InviteScreen from "./invite/InviteScreen";
import HallStep from "./invite/HallStep";
import ConfirmStep from "./invite/ConfirmStep";
import EntryCard from "./invite/EntryCard";
import ChangeStep from "./invite/ChangeStep";
import WaitingForApproval from "./invite/WaitingForApproval";
import { DeclinedScreen, WaitingScreen } from "./invite/StatusScreens";
import {
  DeletedInviteScreen,
  InvalidLinkScreen,
  RemovedInviteScreen,
  InviteErrorScreen,
  InviteLoadingSkeleton,
} from "./invite/InviteFlowStates";
import { useInviteFlow } from "./invite/useInviteFlow";

export default function InviteFlow({ token }: { token: string }) {
  const flow = useInviteFlow({ token });
  const {
    dict,
    lang,
    data,
    error,
    deleted,
    removed,
    invalidLink,
    step,
    setStep,
    theme,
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
    seatLabelOf,
    seatsSummary,
    confirmSeats,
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

  if (deleted) {
    return <DeletedInviteScreen eventName={deleted.eventName} />;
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
    return <InviteErrorScreen error={error} />;
  }
  if (!data || !theme) {
    return <InviteLoadingSkeleton />;
  }

  const { guest, event, venue } = data;

  return (
    <main
      className="min-h-screen"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
        <div className="flex justify-end">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>

        {step === "invite" && (
          <InviteScreen
            event={event}
            venue={venue}
            guest={guest}
            seatsSummary={seatsSummary}
            theme={theme}
            busy={busy}
            declineArmed={declineArmed}
            notice={notice}
            onCancelDecline={() => setDeclineArmed(false)}
            onChooseSeat={() =>
              // v2.4 (item 1): a VIP whose reserved seats already cover
              // the whole party goes straight to confirmation; a VIP
              // with fewer reserved seats than their party size still
              // picks the rest on the map, like everyone else.
              setStep(
                guest.mode === "assigned" &&
                  myBooked.length >= guest.partySize
                  ? "confirm"
                  : "map",
              )
            }
            onDecline={decline}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "map" &&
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
              <HallStep
                tables={data.tables}
                venue={venue}
                theme={theme}
                myHeld={myHeld}
                myHeldIds={myHeldIds}
                holdExpiresAt={holdExpiresAt}
                partySize={guest.partySize}
                bookedCount={myBooked.length}
                seatLabelOf={seatLabelOf}
                notice={notice}
                onSeatClick={(seat) => {
                  // v2.8 Wave 2 (§e.1): "Find my table" opens the map
                  // to LOOK — a confirmed guest viewing their table
                  // must not start a new pick by tapping.
                  if (findMyTableLabel) return;
                  setDeclinedRequest(null);
                  holdSeat(seat);
                }}
                onConfirm={() => setStep("confirm")}
                onBack={() => {
                  if (findMyTableLabel) {
                    setFindMyTableLabel(null);
                    setStep("card");
                    return;
                  }
                  setStep("invite");
                }}
                onHoldExpired={onHoldExpired}
                onDismissNotice={() => setNotice(null)}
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
              seatsSummary={seatsSummary}
              qrUrl={qrUrl}
              token={token}
              onChangeSeat={startSeatChange}
              onChangeMeal={startMealChange}
              onFindMyTable={() => {
                // v2.8 Wave 2 (§e.1): open the map zoomed to the
                // guest's table.
                const first = myBooked[0];
                setFindMyTableLabel(first?.tableLabel ?? null);
                setStep("map");
              }}
            />
          </>
        )}

        {step === "change-map" && (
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
            theme={theme}
            busy={busy}
            notice={notice}
            onRejoin={rejoin}
            onDismissNotice={() => setNotice(null)}
          />
        )}

        {step === "waiting" && (
          <WaitingScreen
            event={event}
            venue={venue}
            guestName={guest.name}
            theme={theme}
          />
        )}
      </div>
    </main>
  );
}
