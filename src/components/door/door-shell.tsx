"use client";
/** Door page shell (header, PIN gate, progress, section order).
 * Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import type { ReactNode } from "react";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, SansDigits } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { formatEventDate, formatEventTime, formatGuestCount } from "@/lib/i18n-client";
import { dismissRejected } from "@/lib/checkin-queue";
import SampleBadge from "@/components/SampleBadge";
import { recoverHref } from "@/lib/shared/share-link";
import type { DoorCtx } from "./door-ctx";

export interface DoorBlocks {
  rushBlock: ReactNode; scanBlock: ReactNode; typeCodeBlock: ReactNode;
  noticeBlock: ReactNode; resultBlock: ReactNode; searchBlock: ReactNode;
  detailBlock: ReactNode; listBlock: ReactNode;
}

export function doorShell(ctx: DoorCtx, blocks: DoorBlocks) {
  const { eventId, dict, lang, eventName, eventDate, pinSet, isNameList, scanOpen,
    setScanOpen, metaError, metaLoading, pinInput, setPinInput, unlocked, pinError, doorLocked,
    pinBusy, progress, code, result, selected, outbox, pending, arrivedList, finished, online,
    refreshPending, sync, tryPin, loadMeta, outsideParty, expected, arrivedParty, pct } = ctx;
  const { rushBlock, scanBlock, typeCodeBlock, noticeBlock, resultBlock,
    searchBlock, detailBlock, listBlock } = blocks;
return (
  <main className="door-screen mx-auto max-w-xl px-4 pb-16 pt-8">
    <header className="flex items-start justify-between gap-4">
      <div>
        <p className="eyebrow eyebrow-gold">
          {dict.doorTitle}
          {eventName ? ` — ${eventName}` : ""}
        </p>
        <h1 className="font-serif mt-2 break-words text-4xl font-semibold [overflow-wrap:anywhere]">
          {eventName ? (
            <SansDigits text={eventName} />
          ) : (
            dict.doorCheckIn
          )}
        </h1>
        {eventDate && (
          <p className="mt-1 text-sm opacity-70">
            <bdi>{formatEventDate(new Date(eventDate), lang)}</bdi>
            {" · "}
            <bdi>{formatEventTime(new Date(eventDate), lang)}</bdi>
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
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
        <p className="text-sm font-semibold text-red-800">
          {dict.checkinEventsFailed}
        </p>
        <button
          type="button"
          onClick={() => void loadMeta()}
          className="pill-action mt-2 rounded-full border px-4 py-2 text-sm font-bold"
          style={{ borderColor: "var(--gold-hairline-solid)" }}
        >
          {dict.tryAgain}
        </button>
      </div>
    )}

    {/* Mode-aware intro (audit D2/D3, ported from the retired
        /checkin runtime): name-list doors are told to search by
        name, QR doors to scan — never QR copy on a name-list
        night. Only after meta resolves, so first paint stays
        the honest loading state above. */}
    {eventName && !metaLoading && (
      <p className="mt-3 text-sm opacity-80">
        {isNameList ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}{" "}
        {isNameList ? dict.checkInHowToNameList : dict.checkInHowTo}
      </p>
    )}

    {eventName && pinSet && unlocked && (
      <p className="mt-2 inline-block rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: "var(--gold-hairline-solid)" }}>
        {dict.doorPinSetMark}
      </p>
    )}

    {/* Security A: no door credential on this device — the event
        link alone cannot open the door. */}
    {eventName && doorLocked && !unlocked && (
      <section className="mt-4 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-4" style={{ borderColor: "var(--gold-hairline)" }} aria-label={dict.doorLinkGateTitle}>
        <h2 className="font-serif text-xl font-semibold">{dict.doorLinkGateTitle}</h2>
        <p className="mt-1 text-sm opacity-70">{dict.doorLinkGateWhy}</p>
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
        className="mt-4 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-4"
        style={{ borderColor: "var(--gold-hairline)" }}
        aria-label={dict.doorPinGateTitle}
      >
        <h2 className="font-serif text-xl font-semibold">
          {dict.doorPinGateTitle}
        </h2>
        <p className="mt-1 text-sm opacity-70">{dict.doorPinGateWhy}</p>
        <label className="mt-3 block">
          <span className="text-sm font-semibold">{dict.doorPinLabel}</span>
          <input
            value={pinInput}
            onChange={(e) =>
              setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") void tryPin(pinInput, false);
            }}
            placeholder={dict.doorPinPlaceholder}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-center font-mono text-xl tracking-[0.2em]"
            style={{ borderColor: "var(--gold-hairline-strong)" }}
          />
        </label>
        {pinError && (
          <p className="mt-2 text-sm font-semibold text-red-800">
            {pinError}
          </p>
        )}
        <button
          type="button"
          onClick={() => void tryPin(pinInput, false)}
          disabled={pinBusy || !pinInput.trim()}
          className="btn-gold mt-4 w-full rounded-full px-6 py-3.5 text-sm font-bold disabled:opacity-50"
        >
          {pinBusy ? dict.pendingCheckingIn : dict.doorGo}
        </button>
      </section>
    )}

    {/* Step 8 (F P8): the progress card is a LIVE card — the dark
        night surface with the night headline ("Arrived X /
        Expected Y — Z%"), not a white admin box. The bar track is
        translucent ivory so it reads on the dark surface. */}
    {unlocked && progress && (
      <section className="card-live mt-4 p-4" aria-label={dict.doorTitle}>
        {/* R13c: the percentage is its own headline unit — the
            old single line ("Arrived 1 / Expected 9 — 11%")
            stranded "11%" alone at 390px. The counts ride as the
            caption line under it, so the % can never dangle. */}
        <p className="font-serif text-3xl font-semibold">
          <span dir="ltr">
            {dict.doorProgressPct.replace("{pct}", String(pct))}
          </span>
        </p>
        <p className="mt-1 text-sm opacity-70">
          {dict.doorProgressCount
            .replace("{arrived}", String(arrivedParty))
            .replace("{expected}", String(expected))}
        </p>
        <div
          className="mt-3 h-3 w-full overflow-hidden rounded-full"
          style={{ background: "var(--live-track)" }}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, background: "var(--chrome-accent-solid)" }}
          />
        </div>
        <p className="mt-2 text-sm opacity-70">
          {dict.doorStillOutsideCount.replace("{count}", formatGuestCount(outsideParty, lang))}
        </p>
      </section>
    )}

    {/* Transform2: offline is stated the moment it happens, not
        only once a scan queues — the volunteer knows scans are
        saved on this phone before the first guest arrives. */}
    {unlocked && !online && (
      <p data-door-offline role="status" className="mt-4 rounded-full border px-4 py-2 text-center text-sm font-bold" style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)", backgroundColor: "var(--chrome-warning-bg)" }}>
        {dict.rushOffline}
      </p>
    )}

    {outbox && outbox.total > 0 && (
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
            className="pill-action shrink-0 rounded-full border px-4 py-2 text-sm font-bold"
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
            <ul className="mt-2 space-y-1 text-sm">
              {outbox.rejectedEntries.map((entry) => (
                <li key={entry.operationId}>
                  <span dir="ltr">
                    {entry.walkin
                      ? dict.doorSyncWalkInEntry.replace("{name}", entry.walkin.name)
                      : (entry.code ?? dict.doorSyncManualEntry)}
                  </span>
                  {entry.lastError ? <> — <span dir="ltr">{entry.lastError}</span></> : null}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                dismissRejected();
                refreshPending();
              }}
              className="pill-action mt-3 rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: "var(--chrome-warning)", color: "var(--chrome-warning)" }}
            >
              {dict.doorSyncDismissRejected}
            </button>
          </>
        )}
      </section>
    )}

    {finished && unlocked && (
      <p className="mt-4 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-4 text-sm font-semibold" style={{ borderColor: "var(--gold-hairline)" }}>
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
            style={{ borderColor: "var(--gold-hairline-solid)" }}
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
        {searchBlock}
        {detailBlock}
        {listBlock}
      </>
    )}

    {/* Finished-event history: who arrived, with entry times. */}
    {finished && unlocked && arrivedList.length > 0 && (
      <section
        className="mt-6 rounded-2xl border bg-[color-mix(in_srgb,var(--chrome-surface)_60%,transparent)] p-4"
        style={{ borderColor: "var(--gold-hairline)" }}
      >
        <h2 className="font-serif text-xl font-semibold">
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
              <span>
                <strong>
                  <SansDigits text={g.guestName} />
                </strong>
                {g.partySize > 1 && (
                  <span className="opacity-70"> · {g.partySize}</span>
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

    <p className="mt-8 text-center text-sm opacity-70">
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

