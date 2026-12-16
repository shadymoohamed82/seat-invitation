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
 * DIVISION (Details Wave 2 slice 3): five host-journey groups —
 * Tonight (always open) · Guests & replies · Seating · Share &
 * print · Access & setup — gold headings, need badges, calm groups
 * collapsed, nothing urgent hidden. Group facts live in
 * dashboard/dashboardGroups.ts, rendering in DashboardGroup.tsx.
 * No section behaviour, count or gate changed; only the order.
 *
 * HOST ACCESS (v1.2 — P0-3): the dashboard opens only through the
 * secret host link. Without a valid secret the API returns the public
 * map but no guest names and no stats, and this shell renders the
 * HostGate instead of the dashboard. Every host action sends the
 * secret as ?host= (see lib/host-client.ts).
 */
import { useMemo } from "react";
import { getHostSecret } from "@/lib/host-client";
import { useLang } from "./LanguageProvider";
import { ErrorNotice } from "@/components/ui";
import HostGate from "./dashboard/HostGate";
import StatsSection from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import VipAssign from "./dashboard/VipAssign";
import SuggestionsSection from "./dashboard/SuggestionsSection";
import SwapSection from "./dashboard/SwapSection";
import SendQueue from "./dashboard/SendQueue"; import NightReport from "./dashboard/NightReport";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import AccountPanel from "./AccountPanel";
import ExceptionInbox from "./dashboard/ExceptionInbox";
import AiJourneyStrip from "./ai-journey/AiJourneyStrip"; // Slice J hunk
import CateringFreeze from "./dashboard/CateringFreeze";
import { useHostCalm } from "./dashboard/useHostCalm";
import { eventPhase } from "@/lib/shared/host-calm";
import AccessRequests from "./dashboard/AccessRequests";
import BulkSeating from "./dashboard/BulkSeating";
import PrintSection from "./dashboard/PrintSection";
import TemplatesSection from "./dashboard/TemplatesSection";
import SeatingRulesPanel from "./dashboard/SeatingRulesPanel";
import ApprovalQueue from "./dashboard/ApprovalQueue";
import DoorSetupChecklist from "./dashboard/DoorSetupChecklist";
import PublishDraftBanner from "./dashboard/PublishDraftBanner";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import DemoBanner from "./DemoBanner";
import HallMapSection from "./dashboard/HallMapSection";
import DashboardGroup, { useDashboardGroups } from "./dashboard/DashboardGroup";
import HostMenu from "./host-menu/HostMenu";
import { groupNeedCounts } from "./dashboard/dashboardGroups";
import { AccessRoleBanner, DashboardSkeleton, DeletedView, LoadErrorView } from "./dashboard/DashboardStates";
export default function Dashboard({ eventId, isDemo = false, publishHref = null }: {
  eventId: string;
  /** True only for the hosted demo event — shows the "Reset demo" button. */
  isDemo?: boolean;
  /** Server-resolved publish entry (funnel on + draft), else null. */
  publishHref?: string | null;
}) {
  const d = useDashboard(eventId);
  // Phase 3 (M5): the VIP reason line below reads the dictionary.
  const { dict } = useLang();
  // Division badges + auto-open, from the same signals NeedsYou
  // lists (dashboardGroups.ts). Memoised so poll renders with
  // unchanged counts do not touch the open state.
  const groupNeeds = useMemo(
    () =>
      groupNeedCounts({
        guests: d.data?.guests ?? [],
        seatRequests: d.seatRequests,
        hasSeating: d.seating,
      }),
    [d.data?.guests, d.seatRequests, d.seating],
  );
  const shareFirst = d.data
    ? isSimpleConfirmation({
        eventType: d.data.event.eventType,
        doorMode: d.data.event.doorMode,
        hasSeating: d.seating,
        mealCount: d.data.event.mealOptions.length,
      })
    : false;
  const groups = useDashboardGroups(groupNeeds, { shareFirst });
  const calm = useHostCalm(eventId);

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
      <HostGate eventId={eventId} hasHostSecret={d.data.hasHostSecret}
        invalidLink={getHostSecret(eventId) !== null}
        eventName={d.data.event.name} onUnlock={() => d.load()} />
    );
  }

  // Unreachable in practice (theme is set whenever data is), but the
  // type keeps it nullable so the composer cannot render unthemed.
  if (!d.theme) return <DashboardSkeleton />;
  const theme = d.theme;
  const { event, venue, tables, stats, guests } = d.data;
  // Phase 3 (M5): d.seating / d.hasMeals come from useDashboard —
  // seating ⟺ venue AND tables, so the composer stays thin.
  const groupProps = (groupId: "tonight" | "guests" | "seating" | "share" | "access") => ({
    groupId,
    needCount: groupNeeds[groupId],
    open: groups.open[groupId],
    onToggle: groups.toggle,
    theme,
  });

  return (
    <>
    {/* Menu chrome lives OUTSIDE <main>: main's .rise transform would
        become the containing block for its fixed bar/rail. */}
    <HostMenu eventName={event.name} settingsHref={d.settingsHref}
      duplicateHref={d.duplicateHref} guestsNeed={groupNeeds.guests} />
    <main
      className="host-interior chrome-bg rise min-h-screen px-4 ai-icon-safe-area host-menu-safe-area pt-5 sm:px-6 lg:ps-72 lg:pt-8"
    >
      <div className="host-shell pb-16">
        <DashboardHeader event={event} venue={venue} theme={theme}
          settingsHref={d.settingsHref} duplicateHref={d.duplicateHref} isDemo={isDemo} />
        {isDemo && <DemoBanner />}
        <AccessRoleBanner callerRole={d.data.callerRole} isDemo={isDemo} />

        {d.notice && (
          <ErrorNotice title={d.notice.title} reason={d.notice.reason}
            action={d.notice.action} onDismiss={d.dismissNotice} />
        )}

        {publishHref && <PublishDraftBanner href={publishHref} />}
        {/* Slice J: producer verb + ask/write/create, named above the night. */}
        <AiJourneyStrip scope="dashboard" eventId={eventId} producerHref="#exception-inbox" />
        <DashboardGroup {...groupProps("tonight")}>
          {/* v2.6 (P1-6): what needs the host, first — approvals,
              non-responders, the numbers deadline, unseated VIPs,
              access requests. Each item links to its section, and
              following a link opens that section's group. */}
          {/* Wave 4 Slice 3: phase-aware tonight — during the night
              the numbers lead; before/after the exception inbox
              leads. One inbox, actions in place, empty = calm. */}
          <div className="flex flex-col">
            <div className={eventPhase(event.date, new Date()) === "during" ? "order-2" : "order-1"}>
              <ExceptionInbox guests={guests} seatRequests={d.seatRequests}
                eventDate={event.date} theme={theme} eventId={eventId}
                eventName={event.name} hasSeating={d.seating}
                freezeSnapshot={calm.freeze?.snapshot ?? null}
                onApprove={(id) => void d.guestAction(id, "approve")}
                onRemind={(id) => void d.guestAction(id, "remind")}
                onWalkin={(id, action) => void d.walkinAction(id, action)} />
            </div>
            {stats && (
              <div className={eventPhase(event.date, new Date()) === "during" ? "order-1" : "order-2"}>
                <StatsSection stats={stats} theme={theme} lastUpdatedAt={d.lastUpdatedAt} pollStale={d.pollStale} hasSeating={d.seating} eventDate={event.date} />
              </div>
            )}
          </div>

          {/* Phase 3 (M5): the hall map is a seating section — it hides
              without seating; the invitation shows the venue instead. */}
          {d.seating && venue && (
            <HallMapSection eventId={eventId} venue={venue} tables={tables}
              seats={d.data.seats} theme={theme} assignGuestId={d.assignGuestId}
              selectedSeatId={d.selectedSeatId} onSeatClick={d.onSeatClick}
              layoutLocked={d.data.layoutLocked} showSampleLegend={isDemo} />
          )}

          <div className="host-tonight-grid host-tonight-grid-even">
          {stats && <MealCounts event={event} stats={stats} theme={theme} />}
          <CateringFreeze event={event} guests={guests} theme={theme}
            hasSeating={d.seating} freeze={calm.freeze} busy={calm.busy}
            onFreeze={() => void calm.act("freeze", d.seating)}
            onUnfreeze={() => void calm.act("unfreeze")} />
          </div>
        </DashboardGroup>

        <DashboardGroup {...groupProps("guests")}>
          {d.seating && <ApprovalQueue eventId={eventId} theme={theme} onCountChange={d.handleSeatRequests} refreshSignal={d.approvalRefresh} />}

          <SendQueue event={event} guests={guests} reminded={d.reminded}
            onApprove={(id) => d.guestAction(id, "approve")}
            onRemind={(id) => d.guestAction(id, "remind")}
            onInviteSent={(id) => d.guestAction(id, "invite-sent")} theme={theme} hasSeating={d.seating} />
          <NightReport event={event} guests={guests} theme={theme} />

          <AccessRequests guests={guests} theme={theme} />

        </DashboardGroup>

        <DashboardGroup {...groupProps("seating")}>
          {/* Phase 3 (M5): VIP assign is seat-bound — without seating
              it hides with a reason line (R9), never silently absent. */}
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

          {/* Phase 3 (M5): the seating sections hide entirely without
              seating — their empty states would read as broken. */}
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
        </DashboardGroup>

        <DashboardGroup {...groupProps("share")}>
          <LinksPanel event={event} guests={guests} waitingCount={d.waitingApprovalCount} onInviteSent={(id) => d.guestAction(id, "invite-sent")}
            resends={d.data.resends ?? []} theme={theme} busy={d.busy}
            onPatchSettings={d.patchSettings} hasSeating={d.seating} />
          <PrintSection event={event} guests={guests} tables={tables} theme={theme} hasSeating={d.seating}
            lastPrint={calm.lastPrint} onPrintPack={() => calm.act("print")} />

          <TemplatesSection eventId={eventId} eventName={event.name} theme={theme} />
        </DashboardGroup>

        <DashboardGroup {...groupProps("access")}>
          <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />

          <AccountPanel event={event} theme={theme} isDemo={isDemo} />

          <DoorSetupChecklist event={event} theme={theme} simpleConfirmation={isSimpleConfirmation({ eventType: event.eventType, doorMode: event.doorMode, hasSeating: d.seating, mealCount: event.mealOptions.length })} />
        </DashboardGroup>
      </div>
    </main>
    </>
  );
}