"use client";

/**
 * Print / PDF seating plan + caterer sheet (v2.6 UI, P1-5) and
 * printable place cards / table tents (full-team round, Phase 2,
 * feature #4).
 *
 * Print stylesheet first, no new dependency: one click prints a
 * paper plan the banquet captain can hold — the hall map with guest
 * names per table — and a caterer sheet with meal counts, total
 * covers and dietary notes. The print-only section is hidden on
 * screen; the print stylesheet hides everything else on paper, so
 * the browser's own "Save as PDF" is the PDF.
 *
 * Place cards reuse the same print path: one card per confirmed
 * guest — name, table, seat and meal ONLY. No QR, no entry code, no
 * link: the card is not a credential, the phone entry card is. The
 * host prints from the dashboard instead of retyping 100–300 names.
 * Two print targets share one window.print() call — the active
 * target's stylesheet is the one rendered (flushSync before the
 * print, so the stylesheet is in the DOM before the print dialog
 * reads it; no invented delay). A per-table filter prints one
 * table at a time for the venue's per-table setup.
 */
import { useState } from "react";
import { flushSync } from "react-dom";
import { useLang } from "@/components/LanguageProvider";
import SampleBadge from "@/components/SampleBadge";
import { formatEventDateTime, mealDisplayName } from "@/lib/i18n-client";
import { buildPlaceCards, type PlaceCard } from "@/lib/shared/place-cards";
import {
  buildCateringSheet, printPackDiff, printPackSnapshot,
} from "@/lib/shared/host-calm";
import { ErrorNotice, LoadFailedNotice } from "@/components/ui";
import type { HostCalmClientState, HostCalmError } from "./useHostCalm";
import type { Event, GuestView, TableWithSeats, VenueTheme } from "@/lib/types";

/**
 * Shared print rule: the target is the only thing on paper, and it
 * starts at the top of page 1 with no blank pages before or after.
 *
 * Measured 2026-12-05 (place-cards.pdf / plan.pdf, A4): the old
 * visibility-only rule left the invisible dashboard occupying its
 * full flow height — the cards PDF was 9 pages (5 blank, the title
 * alone on p6, all cards on p7, 2 blank) and the plan PDF 8 pages
 * (plan on p1, 7 blank). So the collapse below zeroes the height,
 * margins, padding, borders and overflow of every element except
 * the target subtree, and the target is absolutely positioned
 * (mirroring the v2.6 plan rule) so it escapes its collapsed
 * ancestors — the ancestor chain body → #__next → main → section
 * is all static, with no transform/filter/position on it, so the
 * target's containing block is the page itself and no ancestor's
 * overflow clips it. The :not() exclusions mean the target's own
 * styles apply untouched; nothing here needs a re-enable rule.
 */
function printCollapse(target: "#print-plan" | "#print-cards" | "#print-pack"): string {
  return `
          body *:not(${target}):not(${target} *) {
            height: 0 !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            overflow: hidden !important;
          }
      `;
}

/** The seating-plan print CSS — the v2.6 rule, plus the shared collapse (see above). */
export function planPrintCss(): string {
  return `
        @media print {
          body * { visibility: hidden !important; }
          #print-plan, #print-plan * { visibility: visible !important; }
          ${printCollapse("#print-plan")}
          #print-plan { position: absolute; inset: 0; width: 100%; background: #fff !important; color: #000 !important; padding: 16px; }
          #print-plan .print-title, #print-plan h2 { color: #000 !important; }
          #print-plan table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          #print-plan th, #print-plan td { border: 1px solid #999; padding: 6px 8px; text-align: start; font-size: 13px; }
        }
      `;
}

/**
 * The place-cards print CSS. Only #print-cards is visible on
 * paper — the plan, the dashboard and every other section stay
 * hidden AND take no space (shared collapse above). Cards flow in
 * two columns across pages; a card never splits across a page
 * break (break-inside: avoid), and a long name wraps instead of
 * truncating (overflow-wrap: anywhere) — a card that cuts a name
 * sends the guest to the wrong seat.
 */
export function placeCardsPrintCss(): string {
  return `
        @media print {
          body * { visibility: hidden !important; }
          #print-cards, #print-cards * { visibility: visible !important; }
          ${printCollapse("#print-cards")}
          #print-cards { position: absolute; inset: 0; width: 100%; background: #fff !important; color: #000 !important; padding: 16px; }
          #print-cards .print-title { color: #000 !important; }
          #print-cards .place-card-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
          #print-cards .place-card { border: 1.5px solid #000; padding: 12px 14px; break-inside: avoid; page-break-inside: avoid; }
          #print-cards .place-card-event { font-size: 11px; color: #333 !important; }
          #print-cards .place-card-name { font-size: 20px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; }
          #print-cards .place-card-name span { border-color: #000 !important; font-size: 11px; }
          #print-cards .place-card-table { font-size: 14px; font-weight: 700; margin-top: 6px; }
          #print-cards .place-card-meal { font-size: 14px; margin-top: 2px; }
        }
      `;
}

/** Print pack CSS (Wave 4 Slice 3): plan tables + card grid, one target. */
export function packPrintCss(): string {
  return planPrintCss().replaceAll("#print-plan", "#print-pack") + `
        @media print {
          #print-pack .place-card-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
          #print-pack .place-card { border: 1.5px solid #000; padding: 12px 14px; break-inside: avoid; }
          #print-pack .place-card-name { font-size: 20px; font-weight: 700; overflow-wrap: anywhere; }
          #print-pack h2 { page-break-before: always; }
          #print-pack h2:first-of-type { page-break-before: auto; }
        }
      `;
}

/** Cards shown in the on-screen preview (the print run has them all). */
const PREVIEW_CARDS = 12;

export default function PrintSection({
  event,
  guests,
  tables,
  theme,
  /** Phase 3 (M5): false for a seatless event — the seating-plan and
      place-cards parts hide; the caterer sheet stays only while
      meals exist. Defaults true so existing renderers keep the
      seated behaviour. */
  hasSeating = true,
  lastPrint = null,
  onPrintPack,
  calmError = null,
  onCalmRetry,
}: {
  event: Event;
  guests: GuestView[];
  tables: TableWithSeats[];
  theme: VenueTheme;
  hasSeating?: boolean;
  /** Wave 4 Slice 3: last recorded pack run + recorder (host tap).
      Resolves false when the run was not recorded — then the pack
      does not print a version nobody recorded. */
  lastPrint?: HostCalmClientState["lastPrint"];
  onPrintPack?: () => Promise<boolean | void>;
  calmError?: HostCalmError;
  onCalmRetry?: () => void;
}) {
  const { dict, lang } = useLang();
  // Phase 3 (M5): covers and meal counts count SEATS on a seated
  // event (one booking row is one seat) and PEOPLE on a seatless
  // one (confirmed guests by status, one meal choice per party
  // times the party size — the same rule eventStats uses).
  const hasMeals = event.mealOptions.length > 0;
  const seated = guests.filter((g) => g.seats.length > 0);
  const confirmedGuests = guests.filter(
    (g) => g.status === "CONFIRMED" || g.status === "ARRIVED",
  );
  const covers = hasSeating
    ? seated.reduce((n, g) => n + g.seats.length, 0)
    : confirmedGuests.reduce((n, g) => n + g.partySize, 0);
  const mealCounts: Record<string, number> = {};
  if (hasSeating) {
    for (const g of seated) {
      if (g.meal) mealCounts[g.meal] = (mealCounts[g.meal] ?? 0) + g.seats.length;
    }
  } else {
    for (const g of confirmedGuests) {
      if (g.meal) mealCounts[g.meal] = (mealCounts[g.meal] ?? 0) + g.partySize;
    }
  }
  const notes = guests.filter(
    (g) =>
      (g.note && g.note.trim()) ||
      (g.answers && Object.values(g.answers).some((a) => a && a.trim())),
  );

  // Place cards (feature #4): confirmed guests only, per-table
  // filter, and which of the two print targets the next print run
  // is for. The display-name map is label → display name (only
  // where the table has one); the card reads display name ?? label,
  // exactly like the seating plan.
  const displayNames = new Map(
    tables.filter((t) => t.displayName).map((t) => [t.label, t.displayName as string]),
  );
  const [cardTable, setCardTable] = useState<string>("all");
  const [printTarget, setPrintTarget] = useState<"plan" | "cards" | "pack">("plan");
  const cards = buildPlaceCards(
    guests,
    displayNames,
    cardTable === "all" ? null : cardTable,
  );
  const cardTables = [...new Set(cards.map((c) => c.tableLabel))].sort((a, b) =>
    a.localeCompare(b),
  );
  const previewCards = cards.slice(0, PREVIEW_CARDS);

  function cardTableLine(card: PlaceCard): string {
    const table = card.tableDisplayName ?? card.tableLabel;
    const seatWord = card.seatLabels.length === 1 ? dict.placeCardsSeat : dict.placeCardsSeats;
    return `${dict.table} ${table} · ${seatWord} ${card.seatLabels.join(", ")}`;
  }

  function cardMeal(card: PlaceCard): string {
    return card.meal
      ? mealDisplayName(event.mealOptions, event.mealOptionsAr, card.meal, lang)
      : dict.placeCardsNoMeal;
  }

  const packSnapshot = printPackSnapshot(guests, displayNames);
  const packDiff = printPackDiff(lastPrint?.snapshot ?? null, packSnapshot);
  const packChanged = packDiff.added.length + packDiff.removed.length + packDiff.changed.length;
  const cateringSheet = buildCateringSheet(guests);
  const nextVersion = (lastPrint?.version ?? 0) + 1;

  const [printFailed, setPrintFailed] = useState(false);
  async function printPack() {
    // Record first: an unrecorded pack would claim this version
    // again next visit. Failure says so and prints nothing; the
    // unversioned plan/cards above still print.
    if (onPrintPack && (await onPrintPack()) === false) {
      setPrintFailed(true);
      return;
    }
    setPrintFailed(false);
    flushSync(() => setPrintTarget("pack"));
    window.print();
  }

  function print(target: "plan" | "cards") {
    // The stylesheet is chosen by state — flush it into the DOM
    // synchronously, then print. No timeout, no invented delay.
    flushSync(() => setPrintTarget(target));
    window.print();
  }

  // Phase 3 (M5): with no seats and no meals there is nothing to
  // print — no plan, no cards, no caterer sheet — so the section
  // hides instead of rendering an empty print box.
  if (!hasSeating && !hasMeals) return null;

  return (
    <section
      className="card-admin mt-6 p-4"
    >
      <h2 className="chrome-title text-2xl">
        {hasSeating ? dict.printTitle : dict.printCatererTitle}
      </h2>
      <p className="mt-1 text-sm chrome-ink-2">
        {hasSeating ? dict.printWhat : dict.printCatererWhat}
      </p>
      <button
        type="button"
        onClick={() => print("plan")}
        className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-bold"
        style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
      >
        {hasSeating ? dict.printButton : dict.printCatererButton}
      </button>

      {/* Place cards (feature #4) — same print path, second target.
          Phase 3 (M5): seat-bound by definition — the whole block
          hides on a seatless event (buildPlaceCards would return []
          anyway, but an empty "Print place cards" section with a
          disabled button reads as broken). */}
      {hasSeating && (
        <>
          <h3 className="chrome-title mt-6 text-xl">{dict.placeCardsTitle}</h3>
      <p className="mt-1 text-sm chrome-ink-2">{dict.placeCardsWhat}</p>
      <p className="mt-2 text-sm font-semibold">
        {dict.placeCardsCount.replace("{count}", String(cards.length))}
      </p>
      {cards.length > 0 && (
        <label className="mt-2 block text-sm">
          <span className="text-xs chrome-ink-2">{dict.placeCardsTableFilter}</span>
          <select
            aria-label={dict.placeCardsTableFilter}
            value={cardTable}
            onChange={(e) => setCardTable(e.target.value)}
            className="mt-1 block w-full max-w-xs rounded-xl border px-3 py-2 text-sm"
            style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
          >
            <option value="all">{dict.placeCardsAllTables}</option>
            {cardTables.map((label) => (
              <option key={label} value={label}>
                {displayNames.get(label) ?? label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={() => print("cards")}
        disabled={cards.length === 0}
        className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
      >
        {dict.placeCardsButton}
      </button>
      {cards.length === 0 && (
        <p className="mt-2 text-sm chrome-ink-2">{dict.placeCardsEmpty}</p>
      )}
      {previewCards.length > 0 && (
        <div
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
          aria-label={dict.placeCardsTitle}
        >
          {previewCards.map((card) => (
            <div
              key={card.guestId}
              className="rounded-xl border p-3"
              style={{ borderColor: `${theme.gold}66` }}
            >
              <p className="font-serif break-words text-lg font-bold leading-tight">
                {card.name}
                {card.isSample && <SampleBadge />}
              </p>
              <p className="mt-1 text-sm font-semibold" dir="ltr">
                {cardTableLine(card)}
              </p>
              <p className="text-sm chrome-ink-2">{cardMeal(card)}</p>
            </div>
          ))}
        </div>
      )}
      {cards.length > PREVIEW_CARDS && (
        <p className="mt-2 text-sm chrome-ink-2">
          {dict.placeCardsMore.replace("{count}", String(cards.length - PREVIEW_CARDS))}
        </p>
      )}
        </>
      )}

      {hasSeating && (
        <>
          <h3 className="chrome-title mt-6 text-xl">{dict.calmPrintPack}</h3>
          <p className="mt-1 text-sm chrome-ink-2">{dict.calmPrintPackWhat}</p>
          {calmError === "load" && onCalmRetry && (
            <LoadFailedNotice onRetry={onCalmRetry} />
          )}
          {(calmError === "act" || printFailed) && (
            <ErrorNotice title={dict.errorTitle} reason={dict.errorWhy} action={dict.errorNext} />
          )}
          {calmError !== "load" && (
          <p className="mt-2 text-sm">
            {lastPrint
              ? <>{dict.calmPrintVersion} <bdi dir="ltr">{lastPrint.version}</bdi> · <bdi dir="ltr">{lastPrint.snapshot.hash}</bdi></>
              : dict.calmPrintNever}
          </p>
          )}
          {lastPrint && (packChanged === 0
            ? <p className="mt-1 text-sm chrome-ink-2">{dict.calmReprintNone}</p>
            : <ul className="mt-1 text-sm">
                {packDiff.added.length > 0 && <li>{dict.calmReprintAdded}: {packDiff.added.join(", ")}</li>}
                {packDiff.removed.length > 0 && <li>{dict.calmReprintRemoved}: {packDiff.removed.join(", ")}</li>}
                {packDiff.changed.length > 0 && <li>{dict.calmReprintChanged}: {packDiff.changed.join(", ")}</li>}
              </ul>)}
          <button type="button" onClick={() => void printPack()}
            disabled={calmError === "load"}
            className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            style={{ background: theme.gold, color: "var(--ink-on-gold)" }}>
            {dict.calmPrintPackButton} · {dict.calmPrintVersion} <span dir="ltr">{nextVersion}</span>
          </button>
        </>
      )}

      {/* The print stylesheet lives here, next to the section it
          governs — no global CSS change, no new dependency. Only
          the active target's rules are rendered, so printing the
          plan never prints the cards and vice versa. */}
      <style>{printTarget === "cards" ? placeCardsPrintCss() : printTarget === "pack" ? packPrintCss() : planPrintCss()}</style>

      <div id="print-plan" className="hidden print:block" aria-hidden>
        <p className="print-title" style={{ fontSize: 22, fontWeight: 700 }}>{event.name}</p>
        <p style={{ fontSize: 13 }}>
          {formatEventDateTime(new Date(event.date), lang)}
        </p>
        {/* Phase 3 (M5): the names-per-table plan is seating-only —
            a seatless print run is the caterer sheet below. */}
        {hasSeating && (
          <>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
              {dict.printNamesPerTable}
            </h2>
            <table>
              <thead>
                <tr>
                  <th>{dict.table}</th>
                  <th>{dict.guests}</th>
                </tr>
              </thead>
              <tbody>
                {tables.map((t) => {
                  const names = guests
                    .filter((g) => g.seats.some((s) => s.tableLabel === t.label))
                    // Living Demo (020): a sample guest is marked in
                    // the printed name list too — the word, not a
                    // colour, so it survives black-and-white print.
                    .map((g) => (g.isSample ? `${g.name} (${dict.sampleGuest})` : g.name));
                  return (
                    <tr key={t.id}>
                      <td dir="ltr">{t.displayName ?? t.label}</td>
                      <td>{names.length > 0 ? names.join(", ") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
          {dict.printCatererTitle}
        </h2>
        <p style={{ fontSize: 13 }}>
          {dict.printCovers}: {covers}
        </p>
        <table>
          <thead>
            <tr>
              <th>{dict.mealOptions}</th>
              <th>{dict.printMealCounts}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(mealCounts).map(([meal, count]) => (
              <tr key={meal}>
                <td>
                  {mealDisplayName(event.mealOptions, event.mealOptionsAr, meal, lang)}
                </td>
                <td dir="ltr">{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {notes.length > 0 && (
          <>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
              {dict.printDietary}
            </h2>
            <ul style={{ fontSize: 13 }}>
              {notes.map((g) => (
                <li key={g.id}>
                  <strong>{g.name}</strong>
                  {g.isSample ? ` (${dict.sampleGuest})` : ""}
                  {g.note ? `: ${g.note}` : ""}
                  {g.answers
                    ? Object.entries(g.answers)
                        .filter(([, a]) => a && a.trim())
                        .map(([q, a]) => ` — ${q}: ${a}`)
                        .join("")
                    : ""}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Place cards, print-only. Name + table + seat + meal — never
          a QR, an entry code, a link or a token. The event line is
          small type on each card, so a cut card still names its
          dinner. Phase 3 (M5): seat-bound — not rendered seatless. */}
      {hasSeating && (
        <div id="print-cards" className="hidden print:block" aria-hidden>
        <p className="print-title" style={{ fontSize: 22, fontWeight: 700 }}>{event.name}</p>
        <p style={{ fontSize: 13 }}>
          {formatEventDateTime(new Date(event.date), lang)}
        </p>
        <div className="place-card-grid">
          {cards.map((card) => (
            <div key={card.guestId} className="place-card">
              <p className="place-card-event">
                {event.name} · {formatEventDateTime(new Date(event.date), lang)}
              </p>
              <p className="place-card-name">
                {card.name}
                {card.isSample && <SampleBadge className="" />}
              </p>
              <p className="place-card-table" dir="ltr">
                {cardTableLine(card)}
              </p>
              <p className="place-card-meal">{cardMeal(card)}</p>
            </div>
          ))}
        </div>
        </div>
      )}
    
      {hasSeating && (
        <div id="print-pack" className="hidden print:block" aria-hidden>
          <p className="print-title" style={{ fontSize: 22, fontWeight: 700 }}>{event.name}</p>
          <p style={{ fontSize: 13 }}>
            {formatEventDateTime(new Date(event.date), lang)} · {dict.calmPrintPack} ·{" "}
            {dict.calmPrintVersion} <span dir="ltr">{nextVersion}</span> ·{" "}
            <span dir="ltr">{packSnapshot.hash}</span>
          </p>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>{dict.placeCardsTitle}</h2>
          <div className="place-card-grid">
            {buildPlaceCards(guests, displayNames, null).map((card) => (
              <div key={card.guestId} className="place-card">
                <p className="place-card-name">{card.name}{card.isSample && <SampleBadge className="" />}</p>
                <p dir="ltr">{cardTableLine(card)}</p>
                <p>{cardMeal(card)}</p>
              </div>
            ))}
          </div>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>{dict.guests}</h2>
          <table><tbody>
            {guests.filter((g) => g.status === "CONFIRMED" || g.status === "ARRIVED")
              .slice().sort((a, b) => a.name.localeCompare(b.name))
              .map((g) => (
                <tr key={g.id}><td>{g.name}{g.isSample ? ` (${dict.sampleGuest})` : ""}</td>
                <td dir="ltr">{g.seats.map((s) => `${displayNames.get(s.tableLabel) ?? s.tableLabel} · ${s.seatLabel}`).join(", ")}</td></tr>
              ))}
          </tbody></table>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>{dict.printNamesPerTable}</h2>
          <table><tbody>
            {tables.map((t) => (
              <tr key={t.id}><td dir="ltr">{t.displayName ?? t.label}</td>
              <td>{guests.filter((g) => g.seats.some((s) => s.tableLabel === t.label))
                .map((g) => g.isSample ? `${g.name} (${dict.sampleGuest})` : g.name).join(", ") || "—"}</td></tr>
            ))}
          </tbody></table>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>{dict.calmCateringSheet}</h2>
          {cateringSheet.map((t) => (
            <div key={t.tableLabel}>
              <p style={{ fontSize: 14, fontWeight: 700, marginTop: 10 }}>
                {dict.table} <span dir="ltr">{displayNames.get(t.tableLabel) ?? t.tableLabel}</span>
                {Object.entries(t.mealTotals).map(([m, n]) => (
                  <span key={m}> · {mealDisplayName(event.mealOptions, event.mealOptionsAr, m, lang)} <span dir="ltr">{n}</span></span>
                ))}
              </p>
              <table>
                <thead><tr><th>{dict.calmSeat}</th><th>{dict.calmGuest}</th><th>{dict.calmMeal}</th><th>{dict.calmNote}</th></tr></thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={`${r.guestId}-${r.seatLabel}`}>
                      <td dir="ltr">{r.seatLabel}</td><td>{r.guestName}</td>
                      <td>{r.meal ? mealDisplayName(event.mealOptions, event.mealOptionsAr, r.meal, lang) : "—"}</td>
                      <td>{r.note ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
