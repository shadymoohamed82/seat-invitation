"use client";

/**
 * Design42 S5 — the five seating tools as one-open disclosure
 * rows inside the focused hall surface (hall-surface.ts).
 * Closed hall = nothing here: occasion Home shows the one hall
 * row, tap 1 opens map + these rows, tap 2 opens ONE tool.
 * Panels mount only while their row is open (rules/bulk fetch
 * on mount — no fetch for a tool nobody opened). Deep links
 * (#vip/#swap) open the surface at the tool and land on it.
 *
 * Without seating, VIP assign keeps its reason line (never
 * silently absent); Dashboard mounts this only when seating
 * exists, so a hall-view occasion shows no tool ghost.
 */
import { useEffect, type ReactNode } from "react";
import { useLang } from "../LanguageProvider";
import VipAssign from "./VipAssign";
import SuggestionsSection from "./SuggestionsSection";
import SwapSection from "./SwapSection";
import BulkSeating from "./BulkSeating";
import SeatingRulesPanel from "./SeatingRulesPanel";
import {
  toggleHallTool, useHallSurface, type HallToolId,
} from "./hall-surface";
import type { DashboardState } from "./useDashboard";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";

function ToolRow({
  id, title, fact, open, onToggle, children,
}: {
  id: HallToolId;
  title: string;
  fact: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-t" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
      <button type="button" data-seating-tool={id} aria-expanded={open}
        aria-controls={`seating-tool-${id}`} onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 py-3 text-start focus-visible:outline focus-visible:outline-2">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{title}</span>
          <span className="chrome-ink-2 block truncate text-sm">{fact}</span>
        </span>
        <span aria-hidden className={`chrome-ink-2 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}>⌄</span>
      </button>
      {open && <div id={`seating-tool-${id}`} className="pb-5">{children}</div>}
    </div>
  );
}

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
  const surface = useHallSurface(eventId);

  // A deep link opened this tool (#vip/#swap): land on it once
  // it mounts, honouring reduced motion.
  useEffect(() => {
    if (!surface.open || !surface.tool) return;
    if (window.location.hash !== `#${surface.tool}`) return;
    const el = document.getElementById(surface.tool);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }, [surface.open, surface.tool]);

  if (!d.seating) {
    return (
      <section className="border-t py-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
        <h2 className="text-base font-bold">
          {dict.vip} — {dict.assignSeat}
        </h2>
        <p className="chrome-ink-2 mt-1 text-sm">{dict.vipNeedsSeating}</p>
      </section>
    );
  }
  if (!surface.open) return null;

  const unseatedPeople = d.unseatedGuests.reduce((n, g) => n + g.partySize, 0);
  const seatedPeople = d.seatedGuests.reduce((n, g) => n + g.seats.length, 0);
  const unplacedPeople = guests
    .filter((g) => g.status !== "DECLINED" && g.seats.length === 0 && g.mode !== "assigned")
    .reduce((n, g) => n + g.partySize, 0);
  const row = (id: HallToolId) => ({
    id,
    open: surface.tool === id,
    onToggle: () => toggleHallTool(eventId, id),
  });

  return (
    <div data-seating-tools className="mt-2">
      <ToolRow {...row("vip")} title={`${dict.vip} — ${dict.assignSeat}`}
        fact={unseatedPeople > 0
          ? dict.hallToolVipFact.replace("{count}", String(unseatedPeople))
          : dict.noUnseated}>
        <VipAssign unseatedGuests={d.unseatedGuests} guestCount={guests.length}
          assignGuestId={d.assignGuestId} onPickGuest={d.pickAssignGuest}
          selectedSeat={d.selectedSeat} onConfirm={d.confirmVipAssign}
          onCancel={d.cancelSeatSelection} busy={d.busy} theme={theme} />
      </ToolRow>

      <ToolRow {...row("suggestions")} title={dict.suggestions}
        fact={dict.hallToolSuggestionsFact.replace("{count}", String(d.suggestions.length))}>
        <SuggestionsSection suggestions={d.suggestions}
          onRefresh={d.refreshSuggestions} onApply={d.applySuggestion} theme={theme} />
      </ToolRow>

      <ToolRow {...row("rules")} title={dict.rulesTitle} fact={dict.hallToolRulesFact}>
        <SeatingRulesPanel eventId={eventId} guests={guests} theme={theme} />
      </ToolRow>

      {/* Bulk panel renders nothing with zero guests — no empty row. */}
      {guests.length > 0 && (
        <ToolRow {...row("bulk")} title={dict.bulkTitle}
          fact={unplacedPeople > 0
            ? dict.hallToolVipFact.replace("{count}", String(unplacedPeople))
            : dict.noUnseated}>
          <BulkSeating guests={guests} tables={tables} suggestions={d.suggestions}
            onRefreshSuggestions={d.refreshSuggestions} onApplySuggestion={d.applySuggestion}
            onAssign={d.assignOne} theme={theme} />
        </ToolRow>
      )}

      <ToolRow {...row("swap")} title={dict.swapSeats}
        fact={dict.hallToolSeatedFact.replace("{count}", String(seatedPeople))}>
        <SwapSection seatedGuests={d.seatedGuests} swapA={d.swapA} swapB={d.swapB}
          onPickA={d.setSwapA} onPickB={d.setSwapB} onSwap={d.doSwap}
          busy={d.busy} theme={theme} />
      </ToolRow>
    </div>
  );
}
