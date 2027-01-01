"use client";
/** Door page shell (header, PIN gate, progress, section order).
 * Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import type { ReactNode } from "react";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { formatEventDate, formatEventTime, formatGuestCount, formatPartyPeople } from "@/lib/i18n-client";
import { dismissRejected } from "@/lib/checkin-queue";
import SampleBadge from "@/components/SampleBadge";
import { recoverHref } from "@/lib/shared/share-link";
import { normaliseAllDigits } from "@/lib/shared/input-normalize";
import type { DoorCtx } from "./door-ctx";
import type { Dict } from "@/lib/i18n-core";

/** A refused offline scan in plain words — the stored code is
 * never shown raw (it is English/internal), and an unmapped
 * refusal still says the honest generic line above the list. */
function rejectedReason(lastError: string | undefined, dict: Dict): string | null {
  switch (lastError) {
    case "INVALID_CODE": return dict.invalidCodeTitle;
    case "NOT_FOUND": return dict.unknownCodeTitle;
    case "NOT_APPROVED": return dict.waitingApprovalTitle;
    case "NOT_CONFIRMED": return dict.notConfirmedTitle;
    case "WRONG_HALL": return dict.wrongHallTitle;
    case "CONFLICT": return dict.conflictTitle;
    default: return null;
  }
}
import identity from "@/components/identity33/identity.module.css";

export interface DoorBlocks {
  rushBlock: ReactNode; scanBlock: ReactNode; typeCodeBlock: ReactNode;
  noticeBlock: ReactNode; resultBlock: ReactNode; searchBlock: ReactNode;
  detailBlock: ReactNode; listBlock: ReactNode;
}

export function doorShell(ctx: DoorCtx, blocks: DoorBlocks) {
  const { eventId, dict, lang, eventName, eventDate, pinSet, isNameList, scanOpen,
    setScanOpen, metaError, metaLoading, pinInput, setPinInput, unlocked, pinError, doorLocked,
    pinBusy, outbox, arrivedList, historyError, retryHistory, finished, sync, tryPin, loadMeta, refreshPending, result, queuedCode, queuedGuest, notice } = ctx;
  const { rushBlock, scanBlock, typeCodeBlock, noticeBlock, resultBlock,
    searchBlock, detailBlock, listBlock } = blocks;
  // Design40: the verdict owns the ground. The whole door page
  // takes the verdict tint (entered / already / queued / refused)
  // so the answer reads at arm's length before any word is read;
  // the card keeps its own contrast-safe surface on top.
  const verdictKind = notice ? "not-admitted"
    : queuedCode || queuedGuest ? "queued"
    : result ? (result.alreadyEntered ? "already-entered" : "entered") : null;
  const verdictGround = verdictKind === "entered" ? "var(--chrome-success-bg)"
    : verdictKind === "already-entered" ? "var(--chrome-warning-bg)"
    : verdictKind === "not-admitted" ? "var(--chrome-danger-bg)"
    : verdictKind === "queued" ? "color-mix(in srgb, var(--chrome-ink) 10%, var(--chrome-bg))"
    : undefined;
return (
  <main data-door-ground={verdictKind ?? undefined} className={`door-screen min-h-dvh px-[max(1rem,calc((100vw-36rem)/2))] pb-16 pt-4 ${identity.scope}`} style={verdictGround ? { backgroundColor: verdictGround, transition: "background-color 200ms ease" } : undefined}>
    <header className="flex min-h-12 items-center gap-2">
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-xl font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere]">
          {eventName ? <SansDigits text={eventName} /> : dict.doorCheckIn}
        </h1>
        {eventDate && (
          <p className="chrome-ink-2 break-words text-[13px]">
            {dict.doorTitle} · <bdi>{formatEventDate(new Date(eventDate), lang)}</bdi>
            {" · "}
            <bdi>{formatEventTime(new Date(eventDate), lang)}</bdi>
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </header>

    {metaLoading && (
      <DelayedLoading>
        <SkeletonRows rows={2} label={dict.doorLoadingGuests} className="mt-4" />
      </DelayedLoading>
    )}
    {metaError && (
      <div className="mt-4">
        <p className="text-sm font-semibold" role="alert" style={{ color: "var(--chrome-danger)" }}>
          {dict.checkinEventsFailed}
        </p>
        <button
          type="button"
          onClick={() => void loadMeta()}
          className="btn-secondary mt-2 min-h-11 rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--chrome-line-strong)" }}
        >
          {dict.tryAgain}
        </button>
      </div>
    )}

    {/* Mode-aware intro (audit D2/D3): name-list doors are told
        to search by name, QR doors to scan — never QR copy on a
        name-list night. Slice B deleted the how-to line: the
        scanner/search itself is the instruction, so only the
        one what-sentence remains, before unlock only. Only after
        meta resolves, so first paint stays the honest loading
        state above. */}
    {eventName && !metaLoading && !unlocked && (
      <p className="mt-3 text-sm chrome-ink-2">
        {isNameList ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
      </p>
    )}

    {/* Security A: no door credential on this device — the event
        link alone cannot open the door. */}
    {eventName && doorLocked && !unlocked && (
      <section className="mt-4 card p-4" style={{ borderColor: "var(--chrome-line)" }} aria-label={dict.doorLinkGateTitle}>
        <h2 className="text-xl font-extrabold tracking-tight">{dict.doorLinkGateTitle}</h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.doorLinkGateWhy}</p>
        {/* Ready-A: a locked gate still owes one next step — paste
            the full door link the host sent (credential included). */}
        <p className="mt-3 text-sm">
          <a href="/door" className="inline-flex min-h-11 items-center font-semibold underline">{dict.doorBareOpen}</a>
        </p>
      </section>
    )}

    {/* PIN gate — the door PIN, once per device per night. */}
    {eventName && pinSet && !unlocked && (
      <section
        className="mt-4 card p-4"
        style={{ borderColor: "var(--chrome-line)" }}
        aria-label={dict.doorPinGateTitle}
      >
        <h2 className="text-xl font-extrabold tracking-tight">
          {dict.doorPinGateTitle}
        </h2>
        <p className="mt-1 text-sm chrome-ink-2">{dict.doorPinGateWhy}</p>
        <label className="mt-3 block">
          <span className="text-sm font-semibold">{dict.doorPinLabel}</span>
          <input
            type="password"
            value={pinInput}
            onChange={(e) =>
              setPinInput(normaliseAllDigits(e.target.value).replace(/\D/g, "").slice(0, 8))
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") void tryPin(pinInput, false);
            }}
            placeholder={dict.doorPinPlaceholder}
            aria-invalid={pinError ? true : undefined}
            aria-describedby={pinError ? "door-pin-error" : undefined}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-center font-mono text-xl tracking-[0.2em]"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          />
        </label>
        {pinError && (
          <p id="door-pin-error" className="mt-2 text-sm font-semibold" role="alert" style={{ color: "var(--chrome-danger)" }}>
            {pinError}
          </p>
        )}
        <button
          type="button"
          onClick={() => void tryPin(pinInput, false)}
          disabled={pinBusy || !pinInput.trim()}
          className="btn-primary mx-auto mt-4 block min-h-14 w-full max-w-[300px] rounded-full px-6 py-3.5 text-base font-bold disabled:opacity-50"
        >
          {pinBusy ? dict.pendingCheckingIn : dict.doorGo}
        </button>
      </section>
    )}



    {/* Lane D: pending-only is a state too — the door team sees
        "N waiting to sync" while offline, not only after a failure. */}
    {outbox && (outbox.pending > 0 || outbox.rejected > 0 || outbox.failed > 0 || outbox.persistFailed || outbox.overCapacity) && (
      <section
        className="mt-4 rounded-2xl border-2 p-4"
        // Pinned colours: this is an operational warning and must
        // stay readable in venue light AND dark mode — the theme
        // layer overrides amber utilities in dark mode.
        style={{ backgroundColor: "var(--chrome-warning-bg)", color: "var(--chrome-warning)", borderColor: "var(--chrome-warning)" }}
        role={outbox.rejected > 0 || outbox.persistFailed ? "alert" : "status"}
        aria-label={dict.doorSyncTitle}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{dict.doorSyncTitle}</h2>
          <button
            type="button"
            onClick={sync}
            className="btn-secondary min-h-11 shrink-0 rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)" }}
          >
            {dict.syncNow}
          </button>
        </div>
        <ul className="mt-2 space-y-1 text-sm font-semibold">
          {outbox.pending > 0 && (
            <li>{dict.doorSyncPending.replace("{n}", String(outbox.pending))}</li>
          )}
          {outbox.failed > 0 && (
            <li>{dict.doorSyncFailed.replace("{n}", String(outbox.failed))}</li>
          )}
          {outbox.rejected > 0 && (
            <li>{dict.doorSyncRejected.replace("{n}", String(outbox.rejected))}</li>
          )}
        </ul>
        {outbox.overCapacity && (
          <p className="mt-2 text-sm font-bold">{dict.doorSyncOverCapacity}</p>
        )}
        {outbox.persistFailed && (
          <p className="mt-2 text-sm font-bold">{dict.doorSyncPersistFailed}</p>
        )}
        {outbox.rejectedEntries.length > 0 && (
          <>
            <ul className="mt-2 space-y-2 text-sm">
              {outbox.rejectedEntries.map((entry) => {
                const reason = rejectedReason(entry.lastError, dict);
                return (
                  <li key={entry.operationId} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      {entry.walkin ? (
                        <bdi>{dict.doorSyncWalkInEntry.replace("{name}", entry.walkin.name)}</bdi>
                      ) : (
                        <span dir="ltr">{entry.code ?? dict.doorSyncManualEntry}</span>
                      )}
                      {reason ? <span className="block font-semibold">{reason}</span> : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        dismissRejected(entry.operationId);
                        refreshPending();
                      }}
                      className="btn-secondary min-h-11 shrink-0 rounded-full border px-4 py-2 text-sm font-bold"
                      style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)" }}
                    >
                      {dict.dismiss}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => {
                dismissRejected();
                refreshPending();
              }}
              className="btn-secondary mt-3 min-h-11 rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)" }}
            >
              {dict.doorSyncDismissRejected}
            </button>
          </>
        )}
      </section>
    )}

    {finished && unlocked && (
      <p className="mt-4 card p-4 text-sm font-semibold" style={{ borderColor: "var(--chrome-line)" }}>
        {dict.doorFinishedTitle} — {dict.doorFinishedWhy}
      </p>
    )}

    {/* Door-mode order (design §3): QR mode runs scan → typed
        code → result → search → detail → guest list, exactly as
        today. Name-list mode runs search → guest list → detail →
        scan (behind a disclosure) → result. The blocks are the
        SAME sections in both orders — one mode, two surfaces, no
        drift between them. Each block keeps its own guard
        (unlocked / finished / selected), so this composition only
        orders them; it never decides visibility. */}
    {rushBlock}
    {isNameList ? (
      <>
        {searchBlock}
        {listBlock}
        {detailBlock}
        {unlocked && !finished && !scanOpen && (
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            className="mt-6 w-full rounded-full border px-6 py-3.5 text-sm font-bold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.doorScanInstead}
          </button>
        )}
        {unlocked && !finished && scanOpen && (
          <>
            {scanBlock}
            {typeCodeBlock}
          </>
        )}
        {noticeBlock}
        {resultBlock}
      </>
    ) : (
      <>
        {scanBlock}
        {typeCodeBlock}
        {noticeBlock}
        {resultBlock}
        {unlocked && !finished && (
          <h2 data-door-exceptions className="mt-10 text-base font-extrabold chrome-ink-2">{dict.doorOtherWays}</h2>
        )}
        {searchBlock}
        {detailBlock}
        {listBlock}
      </>
    )}

    {finished && unlocked && historyError && (
      <div className="mt-6">
        <p className="text-sm font-semibold" role="alert" style={{ color: "var(--chrome-danger)" }}>
          {dict.doorHistoryFailed}
        </p>
        <button
          type="button"
          onClick={retryHistory}
          className="btn-secondary mt-2 min-h-11 rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--chrome-line-strong)" }}
        >
          {dict.tryAgain}
        </button>
      </div>
    )}

    {/* Finished-event history: who arrived, with entry times. */}
    {finished && unlocked && arrivedList.length > 0 && (
      <section
        className="mt-6 card p-4"
        style={{ borderColor: "var(--chrome-line)" }}
      >
        <h2 className="text-xl font-extrabold tracking-tight">
          {dict.doorArrivedList.replace(
            "{count}",
            formatGuestCount(
              arrivedList.reduce((sum, g) => sum + g.partySize, 0),
              lang,
            ),
          )}
        </h2>
        <ul className="mt-2 space-y-1 text-sm">
          {arrivedList.map((g) => (
            <li
              key={g.guestId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-2"
            >
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                <strong>
                  <SansDigits text={g.guestName} />
                </strong>
                {g.partySize > 1 && (
                  <span className="opacity-70"> · {formatPartyPeople(g.partySize, lang)}</span>
                )}
                {/* Living Demo (D-LD2): the finished-event history
                    labels a sample that checked in. */}
                {g.isSample && <SampleBadge />}
              </span>
              <span className="opacity-80">
                {g.checkedInAt
                  ? `${dict.enteredAt} ${formatEventTime(new Date(g.checkedInAt), lang)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    )}

    <p className="mt-8 text-center text-sm chrome-ink-2">
      {dict.doorNoManage}
    </p>
    {/* R2-6: a guest at the door who lost their link recovers it
        with this event's phone context — quiet, below the work. */}
    <p className="mt-2 text-center text-sm">
      <a href={recoverHref(eventId)} className="inline-flex min-h-11 items-center font-semibold underline">
        {dict.landingLostLink}
      </a>
    </p>
  </main>
);
}

