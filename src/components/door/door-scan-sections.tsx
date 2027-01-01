"use client";
/** Door rush/scan/typed-code/notice/result blocks. Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import { ErrorNotice, PendingSpinner, SansDigits } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import { CrownIcon, PlateIcon } from "@/components/icons";
import { formatEventTime, formatGuestCount, mealDisplayName } from "@/lib/i18n-client";
import { dismissRejected } from "@/lib/checkin-queue";
import { RushHeader, SyncReportCard, WalkInLane } from "./DoorRush";
import type { DoorCtx } from "./door-ctx";

function AlreadyEnteredIcon() {
  return (
    <svg data-door-icon="already-entered" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className="mx-auto h-14 w-14" aria-hidden="true">
      <path d="M12 3 L22 20 H2 Z" />
      <path d="M12 10 v4" />
      <circle cx="12" cy="17" r="0.5" fill="currentColor" />
    </svg>
  );
}
function QueuedIcon() {
  return (
    <svg data-door-icon="queued" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className="mx-auto h-14 w-14" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7 v5 l3.5 2" />
    </svg>
  );
}
function EnteredIcon() {
  return (
    <svg data-door-icon="entered" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className="mx-auto h-14 w-14" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5 L11 15 L15.5 9.5" />
    </svg>
  );
}

function scrollToSearch(input: HTMLInputElement | null) {
  const reduced = typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  input?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  input?.focus();
}

export function doorScanSections(ctx: DoorCtx) {
  const { dict, lang, hasSeating, mealOptions, mealOptionsAr, walkinPolicy, rush,
    setRush, online, syncReport, isNameList, unlocked, progress, code, setCode, busy,
    result, queuedCode, notice, setNotice, cameraOn, cameraError, cameraOpening, hallSections, doorSection,
    searchInputRef, pending, queuedGuest, finished, videoRef, canvasRef, stopCamera, expected, selected, typeCodeOpen, setTypeCodeOpen,
    startCamera, submitCode, recordWalkInAtDoor, accessLabel, partyLine, arrivedParty } = ctx;
const rushBlock = unlocked && !finished ? (
  <>
    <RushHeader insideNow={arrivedParty} expected={expected}
      queued={pending} online={online} rush={rush}
      onToggleRush={() => setRush((r) => !r)} />
    {syncReport && <SyncReportCard report={syncReport} />}
    <WalkInLane policy={walkinPolicy} onRecord={recordWalkInAtDoor} hallSections={hallSections} doorSection={doorSection} />
  </>
) : null;

const scanBlock = (
  <>
    {/* Scan — the primary action, thumb-reachable. */}
    {unlocked && !finished && (
      <>
        <section
          className="mt-6 card p-4"
          style={{ borderColor: "var(--chrome-line)" }}
        >
          {!cameraOn ? (
            <button
              type="button"
              onClick={startCamera}
              // P1-F one gold step: with a guest detail open, the
              // detail's check-in is the job — scan goes quiet.
              className={selected || typeCodeOpen ? "min-h-14 w-full rounded-full border px-6 py-4 text-base font-bold" : "btn-primary mx-auto block min-h-14 w-full max-w-[300px] rounded-full px-6 py-4 text-base font-bold"}
              style={selected || typeCodeOpen ? { borderColor: "var(--chrome-line-strong)" } : undefined}
            >
              {/* D-C2: one label for one action — the same
                  "Scan with camera" as /checkin (dict.scanCamera).
                  "Scan QR" was jargon for the same button. */}
              {dict.scanCamera}
            </button>
          ) : null}
          {cameraOpening && !cameraOn && (
            <p className="mt-3 text-sm font-semibold" role="status">
              {dict.cameraOpening}
            </p>
          )}
          {cameraOn && (
            <>
              <div className="relative">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="aspect-square max-h-[62dvh] w-full rounded-[20px] bg-black object-cover sm:aspect-video"
                />
                {/* Aiming frame: the guest's code goes inside the
                    corners — alignment is the scan, in a rush. */}
                <div data-door-viewfinder aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="aspect-square h-[72%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
                </div>
              </div>
              <button
                type="button"
                onClick={stopCamera}
                className="btn-secondary mt-3 min-h-14 w-full rounded-full border px-6 py-2.5 text-base font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}
              >
                {dict.stopCamera}
              </button>
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
          {cameraError && (
            <p className="mt-2 text-sm font-semibold" role="alert" style={{ color: "var(--chrome-danger)" }}>
              {cameraError}
            </p>
          )}
        </section>
      </>
    )}
  </>
);

const typeCodeBlock = (
  <>
    {unlocked && !finished && (
      /* Design40: typed code is the express lane's fallback — a
         visible 56px secondary button a stressed volunteer finds
         without hunting, never a buried disclosure. Opening it
         makes its submit the one vivid primary (scan goes quiet). */
      <div data-door-type-code className="mt-3">
        <button
          type="button"
          aria-expanded={typeCodeOpen}
          onClick={() => setTypeCodeOpen(!typeCodeOpen)}
          className="flex min-h-14 w-full items-center justify-center rounded-full border-2 px-6 py-3 text-base font-bold"
          style={{ borderColor: "var(--chrome-line-strong)" }}
        >
          {dict.doorTypeCode}
        </button>
        {typeCodeOpen && (
        <section
          className="mt-2 card p-4"
          style={{ borderColor: "var(--chrome-line)" }}
        >
          <label className="block">
            <span className="sr-only">
              {dict.doorTypeCode}
            </span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submitCode(code);
              }}
              placeholder={dict.entryCodePlaceholder}
              dir="ltr"
              autoCapitalize="characters"
              autoComplete="off"
              className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-4 text-center font-mono text-xl tracking-[0.2em]"
              style={{ borderColor: "var(--chrome-line-strong)" }}
            />
          </label>
          <button
            type="button"
            onClick={() => void submitCode(code)}
            disabled={busy || !code.trim()}
            className="btn-primary mx-auto mt-4 block min-h-14 w-full max-w-[300px] rounded-full px-6 py-4 text-base font-bold disabled:opacity-50"
          >
            {busy ? dict.pendingCheckingIn : dict.doorGo}
          </button>
          {!busy && !code.trim() && (
            <p className="mt-2 text-center text-sm chrome-ink-2">
              {dict.enterCodeFirst}
            </p>
          )}
          {/* No-phone escape hatch (design §3/§4): in QR mode the
              phoneless guest is the most likely night-of failure,
              so the manual path is a visible link, not a buried
              feature — one tap scrolls to the search box and
              focuses it. In name-list mode the search IS the
              primary path, so no link is needed. */}
          {!isNameList && (
            <button
              type="button"
              onClick={() => scrollToSearch(searchInputRef.current)}
              className="mt-2 flex min-h-11 w-full items-center justify-center text-center text-base font-semibold underline"
            >
              {dict.doorNoPhone}
            </button>
          )}
        </section>
        )}
      </div>
    )}
  </>
);

const noticeBlock = (
  <>
    {notice && (
      <section
        data-door-verdict="not-admitted"
        role="alert"
        className="mt-6 rounded-[20px] p-6 text-center"
        style={{
          backgroundColor: "var(--chrome-danger-bg)",
          color: "var(--chrome-danger)",
          boxShadow: "inset 0 0 0 2px var(--chrome-danger)",
        }}
      >
        {/* Verdict first, huge — same hero size as QUEUED and
            ALREADY ENTERED, so a refusal reads at arm's length
            before any reason line. */}
        <p className="break-words text-4xl font-extrabold leading-tight [overflow-wrap:anywhere]">{notice.title}</p>
        {notice.reason && <p className="mt-3 text-lg font-bold">{notice.reason}</p>}
        {notice.action && <p className="mt-1 text-base font-semibold">{notice.action}</p>}
        <button
          type="button"
          onClick={() => {
            const toSearch = notice.next === "search";
            setNotice(null);
            if (toSearch) scrollToSearch(searchInputRef.current);
          }}
          className="mt-4 min-h-14 w-full rounded-full border-2 px-6 py-3 text-base font-bold"
          style={{ borderColor: "var(--chrome-danger)" }}
        >
          {notice.next === "search" ? dict.doorNoPhone : dict.doorNextGuest}
        </button>
      </section>
    )}
  </>
);

const resultBlock = (
  <>
    {/* Screen-reader announcement, pre-existing and empty: a live
        region inserted together with its content is not reliably
        announced, so this sr-only region mounts with the page and
        only its text changes (dict EN/AR, same words as the card).
        The visual card below is not itself a live region — one
        announcement, not two. */}
    <p className="sr-only" aria-live="polite" data-door-live>
      {queuedCode
        ? `${queuedCode} — ${dict.doorQueued}`
        : queuedGuest
          ? `${queuedGuest.guestName} — ${dict.doorQueued}`
          : result
            ? result.alreadyEntered
              ? `${dict.alreadyEntered} — ${result.guestName}`
              : dict.doorWelcome.replace("{name}", result.guestName.split(" ")[0])
            : ""}
    </p>
    {/* Last-scan result — sticky under the scan. Also the home of
        the queued cards: a queued scan (by code) or a queued
        manual check-in (by guest name) both say "Queued", never a
        silent success. Step 8 (F P8): the result is a LIVE card
        (the dark night surface, gold hairline) — the door team
        reads it at arm's length in a loud, dark hall. */}
    {(result || queuedCode || queuedGuest) && (
      <section
        className="rise sticky top-2 z-10 mt-6 rounded-[20px] p-6 text-center shadow-[inset_0_0_0_1px_var(--chrome-line)]"
        data-door-result={
          queuedCode || queuedGuest ? "queued" : result?.alreadyEntered ? "already-entered" : "entered"
        }
        style={
          queuedCode || queuedGuest
            ? { backgroundColor: "var(--chrome-warning-bg)", color: "var(--chrome-warning)" }
            : result?.alreadyEntered
              ? { backgroundColor: "var(--chrome-warning-bg)", color: "var(--chrome-warning)", borderWidth: 3, borderStyle: "solid", borderColor: "var(--chrome-warning)" }
              : { backgroundColor: "var(--chrome-success-bg)", color: "var(--chrome-success)" }
        }
      >
        {queuedCode ? (
          <>
            <QueuedIcon />
            {/* P1-F: QUEUED is the verdict word, hero-size first —
                a name/code first at 24px read as a welcome. */}
            <p className="mt-2 break-words text-4xl font-extrabold leading-tight [overflow-wrap:anywhere]">
              {dict.doorQueuedTitle}
            </p>
            <p className="mt-2 text-2xl font-extrabold tracking-tight" dir="ltr">
              {queuedCode}
            </p>
            <p className="mt-2 text-base font-bold">
              {dict.doorQueued}
            </p>
          </>
        ) : queuedGuest ? (
          <>
            <QueuedIcon />
            <p className="mt-2 break-words text-4xl font-extrabold leading-tight [overflow-wrap:anywhere]">
              {dict.doorQueuedTitle}
            </p>
            <p className="mt-2 text-2xl font-extrabold tracking-tight">
              <SansDigits text={queuedGuest.guestName} />
            </p>
            {/* Living Demo (D-LD2): the badge travels with the
                guest — even onto the queued card. */}
            {queuedGuest.isSample && (
              <p className="mt-2">
                <SampleBadge className="" />
              </p>
            )}
            {/* D-C3: no seat line at all when the event has no
                seating — the queued card shows the name + the
                "Queued" line only. On a seated event the guest
                without a table keeps "No seat yet". */}
            {hasSeating && (
              <p className="mt-2 text-lg" dir="ltr">
                {queuedGuest.tableLabel
                  ? queuedGuest.seatLabel
                    ? `${queuedGuest.tableLabel} · ${queuedGuest.seatLabel}`
                    : queuedGuest.tableLabel
                  : dict.stillOutsideNoTable}
              </p>
            )}
            <p className="mt-2 text-base font-bold">
              {dict.doorQueued}
            </p>
          </>
        ) : result ? (
          <>
            {/* Step 8 (F P8): the success moment, rebuilt on the
                entry card's hierarchy — big serif welcome, TABLE +
                SEAT as hero numbers, meal line, gold throughout
                (VIP = crown + gold). Same data, same sticky
                position, same offline/queued behaviour; the green
                "success" line is gone — this product's success
                colour is gold. */}
            {result.alreadyEntered ? (
              <>
                {/* D4: unmistakable at arm's length — warning
                    triangle + the word as hero (dict EN/AR), amber
                    border on the card, triple buzz in the hand.
                    The welcome is gone: this guest is NOT entering
                    now, and the card must never read as a welcome. */}
                <p style={{ color: "var(--amber-text)" }}>
                  <AlreadyEnteredIcon />
                </p>
                <p
                  className="mt-2 break-words text-4xl font-extrabold leading-tight [overflow-wrap:anywhere]"
                  style={{ color: "var(--amber-text)" }}
                >
                  {dict.alreadyEntered}
                </p>
                <p className="mt-2 break-words text-2xl font-extrabold tracking-tight leading-tight [overflow-wrap:anywhere]">
                  <SansDigits text={result.guestName} />
                </p>
              </>
            ) : (
              <>
                <p className="eyebrow">
                  <EnteredIcon />
                </p>
                <p className="mt-2 break-words text-4xl font-extrabold tracking-tight leading-tight [overflow-wrap:anywhere]">
                  <SansDigits
                    text={dict.doorWelcome.replace(
                      "{name}",
                      result.guestName.split(" ")[0],
                    )}
                  />
                </p>
              </>
            )}
            {/* Living Demo (D-LD2): the badge travels with the
                guest into the result card. */}
            {result.isSample && (
              <p className="mt-2">
                <SampleBadge className="" />
              </p>
            )}
            {result.vip && (
              <p
                className="mt-2 flex items-center justify-center gap-1.5 text-sm font-bold"
                style={{ color: "var(--gold-eyebrow)" }}
              >
                <CrownIcon className="h-5 w-5" />
                {dict.vip}
              </p>
            )}
            {result.tableLabel ? (
              <div className="mt-4 flex items-end justify-center gap-8">
                <span className="text-center">
                  <span className={`block text-xs font-bold ${lang === "ar" ? "" : "uppercase tracking-[0.25em]"}`}>
                    {dict.table}
                  </span>
                  <span
                    className="block font-sans text-5xl font-bold leading-tight tabular-nums"
                    dir="ltr"
                  >
                    {result.tableLabel}
                  </span>
                </span>
                {result.seatLabel && (
                  <span className="text-center">
                    <span className={`block text-xs font-bold ${lang === "ar" ? "" : "uppercase tracking-[0.25em]"}`}>
                      {dict.seat}
                    </span>
                    <span
                      className="block font-sans text-5xl font-bold leading-tight tabular-nums"
                      dir="ltr"
                    >
                      {result.seatLabel}
                    </span>
                  </span>
                )}
              </div>
            ) : // D-C3 (extends item 4): no hall, no seat line —
            // hasSeating is the unified rule now (null venueId =
            // no seats by design). A hall event whose guest has
            // no table keeps the line: that guest really has no
            // seat yet (host-assigned, never seated), and the door
            // team must see it. Meta unknown (undefined) keeps
            // the line too — fail safe, never silent.
            !hasSeating ? null : (
              <p className="mt-2 text-lg">{dict.stillOutsideNoTable}</p>
            )}
            {partyLine(result) && (
              <p className="mt-3 text-2xl font-bold">{partyLine(result)}</p>
            )}
            {result.meal && (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-base font-semibold">
                <PlateIcon className="h-4 w-4" />
                {dict.doorMeal.replace(
                  "{meal}",
                  mealDisplayName(mealOptions, mealOptionsAr, result.meal, lang),
                )}
              </p>
            )}
            {accessLabel(result) && (
              <p className="mt-1 text-base font-semibold">
                {accessLabel(result)}
              </p>
            )}
            <p
              className="mt-3 text-lg font-bold"
              style={{ color: result.alreadyEntered ? "var(--amber-text)" : "var(--gold-eyebrow)" }}
            >
              {result.alreadyEntered
                ? dict.doorAlreadyIn.replace(
                    "{time}",
                    formatEventTime(new Date(result.enteredAt), lang),
                  )
                : dict.doorIn.replace(
                    "{time}",
                    formatEventTime(new Date(result.enteredAt), lang),
                  )}
            </p>
          </>
        ) : null}
      </section>
    )}
  </>
);

  return { rushBlock, scanBlock, typeCodeBlock, noticeBlock, resultBlock };
}
