"use client";

/**
 * Host live dashboard — the thin composer (Wave 3 split).
 *
 * This file owns ONLY composition: it calls useDashboard() for all
 * state, loading, polling and actions, renders the non-dashboard
 * states (deleted / error / skeleton / host gate), and lays out one
 * focused component per section under ./dashboard/ — header, hall
 * map, stats, meals, invitation links, VIP assign, suggestions,
 * seating rules, approval queue, bulk seating, swap, non-responders,
 * access requests, print, host access, account, door checklist.
 * A section never fetches: it receives data + callbacks as props.
 *
 * HOST ACCESS (v1.2 — P0-3): the dashboard opens only through the
 * secret host link. Without a valid secret the API returns the public
 * map but no guest names and no stats, and this shell renders the
 * HostGate instead of the dashboard. Every host action sends the
 * secret as ?host= (see lib/host-client.ts).
 */
import { getHostSecret } from "@/lib/host-client";
import { ErrorNotice } from "@/components/ui";
import HostGate from "./dashboard/HostGate";
import StatsSection from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import VipAssign from "./dashboard/VipAssign";
import SuggestionsSection from "./dashboard/SuggestionsSection";
import SwapSection from "./dashboard/SwapSection";
import NonResponders from "./dashboard/NonResponders";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import AccountPanel from "./AccountPanel";
import NeedsYou from "./dashboard/NeedsYou";
import AccessRequests from "./dashboard/AccessRequests";
import BulkSeating from "./dashboard/BulkSeating";
import PrintSection from "./dashboard/PrintSection";
import TemplatesSection from "./dashboard/TemplatesSection";
import SeatingRulesPanel from "./dashboard/SeatingRulesPanel";
import ApprovalQueue from "./dashboard/ApprovalQueue";
import DoorSetupChecklist from "./dashboard/DoorSetupChecklist";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import HallMapSection from "./dashboard/HallMapSection";
import {
  DashboardSkeleton,
  DeletedView,
  LoadErrorView,
} from "./dashboard/DashboardStates";

export default function Dashboard({
  eventId,
  isDemo = false,
}: {
  eventId: string;
  /** True only for the hosted demo event — shows the "Reset demo" button. */
  isDemo?: boolean;
}) {
  const d = useDashboard(eventId);

  if (d.deleted) return <DeletedView eventName={d.deleted.eventName} />;
  // L-02 / S-27: the retry re-runs the dashboard load — the error
  // screen's "Try again" button renders only because a caller
  // passes onRetry.
  if (d.error && !d.data) return <LoadErrorView error={d.error} onRetry={() => void d.load()} />;
  if (!d.data) return <DashboardSkeleton />;

  // No valid host secret → the gate, not the dashboard. The event name
  // and hasHostSecret come from the (public) payload above, so the gate
  // can say what to do next instead of a bare denial. When the host
  // arrived WITH a link that was rejected, the gate says so plainly
  // (v2.5, B) instead of silently asking for the link again.
  if (!d.data.host) {
    return (
      <HostGate
        eventId={eventId}
        hasHostSecret={d.data.hasHostSecret}
        invalidLink={getHostSecret(eventId) !== null}
        eventName={d.data.event.name}
        onUnlock={() => d.load()}
      />
    );
  }

  // Unreachable in practice (theme is set whenever data is), but the
  // type keeps it nullable so the composer cannot render unthemed.
  if (!d.theme) return <DashboardSkeleton />;
  const theme = d.theme;
  const { event, venue, tables, stats, guests } = d.data;
  // Phase 3 (M2–M4 guard, §7.4): the hasHall gate. A no-hall event
  // has no venue to draw — the hall map (which reads venue.isCustom
  // / venue.photo / venue.features) does not render at all, and the
  // theme already falls back to the product default (effectiveTheme,
  // M1). The full M5 rendering work (hiding the seating sections,
  // the attendance card, status-based stats) follows; until then
  // the seating sections show their empty states, but nothing
  // crashes — that is this guard's acceptance.
  const hasHall = venue != null;

  return (
    <main
      className="min-h-screen px-4 pb-16 pt-6"
      style={{ background: theme.bg, color: theme.ink }}
    >
      <div className="mx-auto max-w-3xl">
        <DashboardHeader
          event={event}
          venue={venue}
          theme={theme}
          settingsHref={d.settingsHref}
          duplicateHref={d.duplicateHref}
        />

        {d.notice && (
          <ErrorNotice
            title={d.notice.title}
            reason={d.notice.reason}
            action={d.notice.action}
            onDismiss={d.dismissNotice}
          />
        )}

        {/* v2.6 (P1-6): what needs the host, first — approvals,
            non-responders, the numbers deadline, unseated VIPs,
            access requests. Each item links to its section. */}
        {stats && (
          <NeedsYou
            pendingApproval={stats.pendingApproval}
            nonResponders={d.nonResponders.length}
            numbersDeadline={event.numbersDeadline}
            vipUnseated={d.vipUnseated}
            accessRequests={d.accessRequestCount}
            seatRequests={d.seatRequests}
            theme={theme}
          />
        )}

        {stats && <StatsSection stats={stats} theme={theme} lastUpdatedAt={d.lastUpdatedAt} pollStale={d.pollStale} />}

        {/* Phase 3 (M2–M4 guard, §7.4): the hasHall gate — no venue,
            no hall map. `venue` narrows the prop for the section. */}
        {hasHall && venue && (
          <HallMapSection
            eventId={eventId}
            venue={venue}
            tables={tables}
            seats={d.data.seats}
            theme={theme}
            assignGuestId={d.assignGuestId}
            selectedSeatId={d.selectedSeatId}
            onSeatClick={d.onSeatClick}
            layoutLocked={d.data.layoutLocked}
          />
        )}

        {stats && <MealCounts event={event} stats={stats} theme={theme} />}

        <LinksPanel
          event={event}
          guests={guests}
          waitingCount={d.waitingApprovalCount}
          resends={d.data.resends ?? []}
          theme={theme}
          busy={d.busy}
          onPatchSettings={d.patchSettings}
        />

        <VipAssign
          unseatedGuests={d.unseatedGuests}
          guestCount={guests.length}
          assignGuestId={d.assignGuestId}
          onPickGuest={d.pickAssignGuest}
          selectedSeat={d.selectedSeat}
          onConfirm={d.confirmVipAssign}
          onCancel={d.cancelSeatSelection}
          busy={d.busy}
          theme={theme}
        />

        <SuggestionsSection
          suggestions={d.suggestions}
          onRefresh={d.refreshSuggestions}
          onApply={d.applySuggestion}
          theme={theme}
        />

        <SeatingRulesPanel eventId={eventId} guests={guests} theme={theme} />

        <ApprovalQueue eventId={eventId} theme={theme} onCountChange={d.handleSeatRequests} refreshSignal={d.approvalRefresh} />

        <BulkSeating
          guests={guests}
          tables={tables}
          suggestions={d.suggestions}
          onRefreshSuggestions={d.refreshSuggestions}
          onApplySuggestion={d.applySuggestion}
          onAssign={d.assignOne}
          theme={theme}
        />

        <SwapSection
          seatedGuests={d.seatedGuests}
          swapA={d.swapA}
          swapB={d.swapB}
          onPickA={d.setSwapA}
          onPickB={d.setSwapB}
          onSwap={d.doSwap}
          busy={d.busy}
          theme={theme}
        />

        <NonResponders
          event={event}
          venue={venue}
          nonResponders={d.nonResponders}
          guestCount={guests.length}
          reminded={d.reminded}
          onApprove={(id) => d.guestAction(id, "approve")}
          onRemind={(id) => d.guestAction(id, "remind")}
          theme={theme}
        />

        <AccessRequests guests={guests} theme={theme} />

        <PrintSection event={event} guests={guests} tables={tables} theme={theme} />

        <TemplatesSection eventId={eventId} theme={theme} />

        <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />

        <AccountPanel event={event} theme={theme} isDemo={isDemo} />

        <DoorSetupChecklist event={event} theme={theme} />
      </div>
    </main>
  );
}
