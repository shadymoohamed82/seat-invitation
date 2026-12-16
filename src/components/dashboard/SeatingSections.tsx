"use client";

/**
 * Dashboard — the Seating group's sections (CI264 extraction).
 *
 * VIP assign, suggestions, seating rules, bulk seating and swaps,
 * in the composer's original order with the original gates: VIP
 * assign hides with a reason line without seating (never silently
 * absent); the rest hide entirely, their empty states would read
 * as broken. Receives the dashboard state + the composer's data;
 * never fetches.
 */
import { useLang } from "../LanguageProvider";
import VipAssign from "./VipAssign";
import SuggestionsSection from "./SuggestionsSection";
import SwapSection from "./SwapSection";
import BulkSeating from "./BulkSeating";
import SeatingRulesPanel from "./SeatingRulesPanel";
import type { DashboardState } from "./useDashboard";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";

export default function SeatingSections({
  d,
  eventId,
  guests,
  tables,
  theme,
}: {
  d: DashboardState;
  eventId: string;
  guests: GuestView[];
  tables: TableWithSeats[];
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  return (
    <>
      {d.seating ? (
        <VipAssign unseatedGuests={d.unseatedGuests} guestCount={guests.length}
          assignGuestId={d.assignGuestId} onPickGuest={d.pickAssignGuest}
          selectedSeat={d.selectedSeat} onConfirm={d.confirmVipAssign}
          onCancel={d.cancelSeatSelection} busy={d.busy} theme={theme} />
      ) : (
        <section className="card-admin mt-6 p-4">
          <h2 className="font-serif text-2xl font-semibold">
            {dict.vip} — {dict.assignSeat}
          </h2>
          <p className="chrome-ink-2 mt-1 text-sm">{dict.vipNeedsSeating}</p>
        </section>
      )}

      {d.seating && (
        <SuggestionsSection suggestions={d.suggestions}
          onRefresh={d.refreshSuggestions} onApply={d.applySuggestion} theme={theme} />
      )}

      {d.seating && <SeatingRulesPanel eventId={eventId} guests={guests} theme={theme} />}

      {d.seating && (
        <BulkSeating guests={guests} tables={tables} suggestions={d.suggestions}
          onRefreshSuggestions={d.refreshSuggestions} onApplySuggestion={d.applySuggestion}
          onAssign={d.assignOne} theme={theme} />
      )}

      {d.seating && (
        <SwapSection seatedGuests={d.seatedGuests} swapA={d.swapA} swapB={d.swapB}
          onPickA={d.setSwapA} onPickB={d.setSwapB} onSwap={d.doSwap}
          busy={d.busy} theme={theme} />
      )}
    </>
  );
}
