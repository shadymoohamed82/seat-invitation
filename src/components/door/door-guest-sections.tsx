"use client";
/** Door search/detail/still-outside blocks. Moved verbatim from DoorView.tsx (row 6); behaviour unchanged. */
import { PendingSpinner, SansDigits } from "@/components/ui";
import SampleBadge from "@/components/SampleBadge";
import { CrownIcon, PlateIcon } from "@/components/icons";
import { formatEventTime, formatGuestCount, formatPartyPeople, guestStatusLabel, mealDisplayName } from "@/lib/i18n-client";
import type { DoorCtx } from "./door-ctx";

/** Initial still-outside rows in the DOM. A 300-guest night
 *  re-rendered 300 buttons on every 3 s poll; the door searches
 *  by name for anyone past the first screenful, and Show all
 *  remains one tap for the full list. */
export const OUTSIDE_ROW_CAP = 50;

export function doorGuestSections(ctx: DoorCtx) {
  const { dict, lang, mealOptions, mealOptionsAr, isNameList, unlocked, progress,
    showStillOutside, setShowStillOutside, showAllOutside, setShowAllOutside,
    code, busy, query, setQuery, searching,
    searched, searchResults, selected, setSelected, manualBusy, manualArm,
    setManualArm, searchInputRef, finished, loadMeta, searchGuests, openGuest,
    manualCheckIn, accessLabel, partyLine, tableSeat, selectedSeat, sortedResults,
    sortedOutside, outsideParty, expected, nameCollator } = ctx;
const searchBlock = (
  <>
    {/* Search by name or entry code. In name-list mode this is the
        primary action (design §3.2): the placeholder names the job,
        results appear as the door types, and rows sort A–Z. */}
    {unlocked && !finished && (
      <section
        className="mt-6 card p-4"
        style={{ borderColor: "var(--chrome-line)" }}
      >
        <label className="block">
          <span className="text-sm font-semibold">
            {dict.doorSearchLabel}
          </span>
          <input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void searchGuests();
            }}
            placeholder={isNameList ? dict.doorSearchNamePlaceholder : dict.doorSearchPlaceholder}
            autoComplete="off"
            className="mt-2 w-full rounded-xl border bg-[var(--chrome-surface)] px-4 py-3 text-lg"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          />
        </label>
        <button
          type="button"
          onClick={() => void searchGuests()}
          disabled={searching || !query.trim()}
          aria-busy={searching}
          // P1-F one gold step: search is the primary job only in
          // name-list mode (and yields to an open guest detail);
          // in QR mode it is the quiet fallback beside the scanner.
          className={`${isNameList && !selected ? "btn-primary" : "border"} mx-auto block mt-3 min-h-14 w-full max-w-[300px] rounded-full px-6 py-3 text-base font-bold ${searching ? "btn-shimmer" : "disabled:opacity-50"}`}
          style={isNameList && !selected ? undefined : { borderColor: "var(--chrome-line-strong)" }}
        >
          {searching ? (
            <span className="inline-flex items-center justify-center gap-2">
              <PendingSpinner />
              {dict.pendingSearchingGuests}
            </span>
          ) : (
            dict.doorSearchLabel
          )}
        </button>
        {/* F-3 (§2c): a disabled button says why — the door team
            never has to guess what is missing. Shown only while
            the button is disabled for an empty search, never
            while it is busy searching. */}
        {!searching && !query.trim() && (
          <p className="mt-2 text-sm chrome-ink-2">{dict.doorSearchNeed}</p>
        )}
        {searched && !searching && searchResults.length === 0 && (
          <p className="mt-3 text-sm font-semibold">
            {dict.doorSearchNoResults}
          </p>
        )}
        {searchResults.length > 0 && (
          <ul className="mt-3 space-y-2">
            {sortedResults.map((g) => {
              // D-C3: the seat line — null when the event has no
              // seating; the party size stands alone then, never
              // after a dangling "·".
              const seat = tableSeat(g);
              const seatLine =
                seat && g.partySize > 1
                  ? `${seat} · ${formatPartyPeople(g.partySize, lang)}`
                  : (seat ?? (g.partySize > 1 ? formatPartyPeople(g.partySize, lang) : null));
              return (
              <li key={g.guestId}>
                <button
                  type="button"
                  onClick={() => void openGuest(g.guestId)}
                  className="w-full rounded-2xl border bg-[var(--chrome-surface)] p-3 text-start shadow-sm"
                  style={{ borderColor: "var(--chrome-line-strong)" }}
                >
                  <span className="block font-semibold">
                    <SansDigits text={g.guestName} />
                    {g.vip && (
                      <span className="ms-2 text-xs font-bold" style={{ color: "var(--chrome-accent-strong)" }}>
                        ★ {dict.vip}
                      </span>
                    )}
                    {/* Living Demo (D-LD2): a sample in the search
                        results is labelled like every other row. */}
                    {g.isSample && <SampleBadge />}
                    {g.groupName && (
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: "var(--chrome-line-strong)" }}>
                        {g.groupName}
                      </span>
                    )}
                  </span>
                  {seatLine && (
                    <span className="mt-1 block text-sm chrome-ink-2">
                      <bdi>{seatLine}</bdi>
                    </span>
                  )}
                  <span className="mt-1 block text-sm font-semibold">
                    {g.status === "DECLINED"
                      ? dict.doorNotComing
                      : guestStatusLabel(g.status, dict)}
                  </span>
                </button>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    )}
  </>
);

const detailBlock = (
  <>
    {/* Guest detail. */}
    {selected && (
      <section
        className="mt-6 card p-6"
        style={{ borderColor: "var(--chrome-line-strong)" }}
        aria-label={dict.doorGuestDetail}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere]">
            <SansDigits text={selected.guestName} />
          </p>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="btn-secondary min-h-11 min-w-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
            aria-label={dict.cancel}
          >
            ✕
          </button>
        </div>
        {/* Living Demo (D-LD2): the detail carries the badge too. */}
        {selected.isSample && (
          <p className="mt-2">
            <SampleBadge className="" />
          </p>
        )}
        {selected.vip && (
          <p className="mt-2">
            <span
              className="inline-block rounded-full border px-3 py-1 text-xs font-bold"
              style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-accent-strong)" }}
            >
              ★ {dict.vip}
            </span>
          </p>
        )}
        {selected.groupName && (
          <p className="mt-2">
            <span
              className="inline-block rounded-full border px-3 py-1 text-xs font-semibold"
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              {selected.groupName}
            </span>
          </p>
        )}
        {/* D-C3: no seat line at all when the event has no
            seating — selectedSeat is null then, never "No seat
            yet". */}
        {selectedSeat && (
          <p className="mt-2 text-lg"><bdi>{selectedSeat}</bdi></p>
        )}
        {partyLine(selected) && (
          <p className="mt-1 text-sm chrome-ink-2">
            {partyLine(selected)}
          </p>
        )}
        {selected.meal && (
          <p className="mt-1 text-sm">
            {dict.doorMeal.replace(
              "{meal}",
              mealDisplayName(mealOptions, mealOptionsAr, selected.meal, lang),
            )}
          </p>
        )}
        {accessLabel(selected) && (
          <p className="mt-1 text-sm font-semibold">
            {accessLabel(selected)}
          </p>
        )}
        <p className="mt-2 text-sm font-semibold">
          {selected.status === "DECLINED"
            ? dict.doorNotComing
            : guestStatusLabel(selected.status, dict)}
          {selected.checkedInAt
            ? ` — ${dict.enteredAt} ${formatEventTime(new Date(selected.checkedInAt), lang)}`
            : ""}
        </p>
        {/* Read-aloud cross-check (design §3.4): the door reads the
            table + seat aloud and the guest confirms or corrects —
            the last cheap check before the tap, and what stops a
            wrong-"Sara" check-in alongside the two-tap below. */}
        {!finished &&
          selected.status !== "ARRIVED" &&
          selected.status !== "DECLINED" &&
          selected.tableLabel && (
            <p className="mt-2 text-sm font-semibold">
              {dict.doorReadAloud.replace("{tableseat}", selectedSeat ?? "")}
            </p>
          )}
        {/* Two-tap manual check-in (design §3.4): tap 1 arms the
            button — which NAMES the guest — tap 2 confirms. A
            DECLINED guest shows "Not coming" with NO button (the
            server refuses them too, 409 NOT_CONFIRMED), and an
            ARRIVED guest shows their entry time with no button. */}
        {!finished &&
          selected.status !== "ARRIVED" &&
          selected.status !== "DECLINED" && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (
                    manualArm?.guestId === selected.guestId &&
                    manualArm?.hostConfirmed === false
                  ) {
                    void manualCheckIn(selected);
                  } else {
                    setManualArm({ guestId: selected.guestId, hostConfirmed: false });
                  }
                }}
                disabled={manualBusy}
                className="btn-primary mx-auto mt-4 block min-h-14 w-full max-w-[300px] rounded-full px-6 py-3.5 text-base font-bold disabled:opacity-50"
              >
                {manualBusy
                  ? dict.pendingCheckingIn
                  : manualArm?.guestId === selected.guestId && manualArm?.hostConfirmed === false
                    ? dict.doorCheckInConfirm.replace(
                        "{name}",
                        selected.guestName.split(" ")[0],
                      )
                    : dict.checkInButton}
              </button>
              {/* Host-confirmed (design §4 step 5): the door could
                  not verify this guest alone and called the host,
                  who confirmed them by phone. Same two-tap, but the
                  entry is recorded as 'manual-host-confirmed' so
                  the host sees afterwards which entries were their
                  call. Never a bypass: the same booking + finished
                  guards apply. */}
              <button
                type="button"
                onClick={() => {
                  if (
                    manualArm?.guestId === selected.guestId &&
                    manualArm?.hostConfirmed === true
                  ) {
                    void manualCheckIn(selected, { hostConfirmed: true });
                  } else {
                    setManualArm({ guestId: selected.guestId, hostConfirmed: true });
                  }
                }}
                disabled={manualBusy}
                className="mt-3 w-full rounded-full border px-6 py-3 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: "var(--chrome-line-strong)" }}
              >
                {manualBusy
                  ? dict.pendingCheckingIn
                  : manualArm?.guestId === selected.guestId && manualArm?.hostConfirmed === true
                    ? dict.doorHostConfirmedCheckIn.replace(
                        "{name}",
                        selected.guestName.split(" ")[0],
                      )
                    : dict.doorHostConfirmed}
              </button>
            </>
          )}
      </section>
    )}
  </>
);

const listBlock = (
  <>
    {/* Still outside — below the fold by design, read-only. In
        name-list mode this IS the door's working surface (design
        §3.3): the header names it the guest list, and loadMeta
        opens it expanded; in QR mode it stays collapsed below the
        fold, as today — the scan is faster than the list there. */}
    {unlocked && progress && (
      <section
        className="mt-6 card p-4"
        style={{ borderColor: "var(--chrome-line)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold tracking-tight">
            {isNameList
              ? dict.doorGuestListHeader.replace("{n}", formatGuestCount(outsideParty, lang))
              : dict.doorStillOutsideHeader.replace(
                  "{count}",
                  formatGuestCount(outsideParty, lang),
                )}
          </h2>
          <button
            type="button"
            onClick={() => setShowStillOutside((v) => !v)}
            className="btn-secondary min-h-11 min-w-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {showStillOutside
              ? dict.stillOutsideHide
              : dict.stillOutsideShow}
          </button>
        </div>
        {showStillOutside &&
          (sortedOutside.length === 0 ? (
            <p className="mt-2 text-sm chrome-ink-2">
              {dict.stillOutsideEmpty}
            </p>
          ) : (
            <>
            <ul className="mt-2 space-y-1 text-sm">
              {(showAllOutside ? sortedOutside : sortedOutside.slice(0, OUTSIDE_ROW_CAP)).map((g) => {
                // D-C3: the seat line — null when the event has
                // no seating, and the row shows no seat span.
                const seat = tableSeat(g);
                return (
                <li key={g.guestId}>
                  <button
                    type="button"
                    onClick={() => void openGuest(g.guestId)}
                    className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-2 text-start"
                  >
                    <span>
                      <strong>
                        <SansDigits text={g.guestName} />
                      </strong>
                      {g.partySize > 1 && (
                        <span className="opacity-70"> · {formatPartyPeople(g.partySize, lang)}</span>
                      )}
                      <span className="ms-2 rounded-full border px-2 py-0.5 text-xs font-semibold">
                        {guestStatusLabel(g.status, dict)}
                      </span>
                      {/* Living Demo (D-LD2): every sample row in
                          the still-outside list is labelled. */}
                      {g.isSample && <SampleBadge />}
                    </span>
                    {seat && (
                      <bdi className="opacity-80">{seat}</bdi>
                    )}
                  </button>
                </li>
                );
              })}
            </ul>
            {sortedOutside.length > OUTSIDE_ROW_CAP && (
              <button
                type="button"
                onClick={() => setShowAllOutside((v) => !v)}
                aria-expanded={showAllOutside}
                className="mt-2 flex min-h-11 w-full items-center justify-center text-sm font-semibold underline underline-offset-4"
              >
                {showAllOutside
                  ? dict.showLess
                  : `${dict.showAll} · ${dict.showingOf
                      .replace("{shown}", String(OUTSIDE_ROW_CAP))
                      .replace("{total}", String(sortedOutside.length))}`}
              </button>
            )}
            </>
          ))}
        {/* C#10 — waiting for host approval: general-link guests
            the host has not approved yet. They are VISIBLE here
            (never hidden) and NOT counted in arrived/expected
            above — the door refuses them, and the host approves
            them from the dashboard. Plain rows, not buttons: there
            is no check-in to open for them. */}
        {(progress?.pendingApproval ?? []).length > 0 && (
          <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--chrome-line)" }}>
            <h3 className="text-lg font-extrabold tracking-tight">
              {dict.waitingApproval}
            </h3>
            <ul className="mt-2 space-y-1 text-sm">
              {[...(progress?.pendingApproval ?? [])]
                .sort((a, b) => nameCollator(a.guestName, b.guestName))
                .map((g) => (
                  <li
                    key={g.guestId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-2"
                  >
                    <span>
                      <strong>
                        <SansDigits text={g.guestName} />
                      </strong>
                      {g.partySize > 1 && (
                        <span className="opacity-70"> · {formatPartyPeople(g.partySize, lang)}</span>
                      )}
                    </span>
                    <span className="rounded-full border px-2 py-0.5 text-xs font-semibold opacity-80">
                      {dict.waitingApproval}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>
    )}
  </>
);

  return { searchBlock, detailBlock, listBlock };
}
