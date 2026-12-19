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
import { ErrorNotice } from "@/components/ui";
import HostGate from "./dashboard/HostGate";
import StatsSection from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import SendQueue from "./dashboard/SendQueue"; import NightReport from "./dashboard/NightReport";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import AccountPanel from "./AccountPanel";
import ExceptionInbox from "./dashboard/ExceptionInbox";
import AiJourneyStrip from "./ai-journey/AiJourneyStrip"; // Slice J hunk
import CateringFreeze from "./dashboard/CateringFreeze";
import { useHostCalm } from "./dashboard/useHostCalm";
import { eventPhase } from "@/lib/shared/host-calm";
import AccessRequests from "./dashboard/AccessRequests";
import PrintSection from "./dashboard/PrintSection";
import TemplatesSection from "./dashboard/TemplatesSection";
import ApprovalQueue from "./dashboard/ApprovalQueue";
import DoorSetupChecklist from "./dashboard/DoorSetupChecklist";
import SeatingSections from "./dashboard/SeatingSections";
import PublishDraftBanner from "./dashboard/PublishDraftBanner";
import EventReadiness from "./dashboard/EventReadiness";
import { eventReadiness } from "./dashboard/eventReadiness";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import CoupleHub from "./dashboard/CoupleHub";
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
  const simpleConfirmation = isSimpleConfirmation({
    eventType: event.eventType, doorMode: event.doorMode,
    hasSeating: d.seating, mealCount: event.mealOptions.length,
  });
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
      duplicateHref={d.duplicateHref} guestsNeed={groupNeeds.guests} hasSeating={d.seating} />
    <main
      className="host-interior chrome-bg rise min-h-screen px-4 ai-icon-safe-area host-menu-safe-area pt-5 sm:px-6 lg:ps-72 lg:pt-8"
    >
      <div className="host-shell pb-16">
        <DashboardHeader event={event} venue={venue} theme={theme}
          settingsHref={d.settingsHref} duplicateHref={d.duplicateHref} isDemo={isDemo}
          simpleConfirmation={simpleConfirmation} />
        {isDemo && <DemoBanner eventId={eventId} />}
        {/* Shape S7 couple hub: confirmation occasions only (the
            model returns show=false otherwise); connected parts,
            one-tap guest view, one-source counts/preview. */}
        <CoupleHub event={event} venue={venue} tableCount={tables.length}
          stats={stats} seatedPeople={guests.reduce((n, g) => n + g.seats.length, 0)}
          settingsHref={d.settingsHref} busy={d.busy}
          onPatchSettings={d.patchSettings} />
        <AccessRoleBanner callerRole={d.data.callerRole} isDemo={isDemo} />

        {d.notice && (
          <ErrorNotice title={d.notice.title} reason={d.notice.reason}
            action={d.notice.action} onDismiss={d.dismissNotice} />
        )}

        {publishHref && <PublishDraftBanner href={publishHref} />}
        {/* UX-C: the sections as one journey — add guests, share,
            replies, then only the opted-in seating/door steps.
            Persona-true + honest signals (eventReadiness.ts);
            hidden on demo and once the night starts. */}
        <EventReadiness eventId={eventId} readiness={eventReadiness({
          linkMode: event.linkMode,
          generalLinkOpens: event.generalLinkOpens,
          hasSeating: d.seating,
          simpleConfirmation,
          phase: eventPhase(event.date, new Date()),
          isDemo,
          seatRequests: d.seatRequests,
          guests,
        })} />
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
            <HallMapSection eventId={eventId} venue={venue} tables={tables} hallSections={event.hallSections}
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

        {/* Persona-true: seating off = no ghost section; adding a
            hall stays an explicit choice in Settings. */}
        {d.seating && (
          <DashboardGroup {...groupProps("seating")}>
            <SeatingSections d={d} eventId={eventId} guests={guests} tables={tables} theme={theme} />
          </DashboardGroup>
        )}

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

          <DoorSetupChecklist event={event} theme={theme} simpleConfirmation={simpleConfirmation} />
        </DashboardGroup>
      </div>
    </main>
    </>
  );
}