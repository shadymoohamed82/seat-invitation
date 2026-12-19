"use client";

/**
 * Host live dashboard — the thin composer (Wave 3 split).
 *
 * This file owns ONLY composition: it calls useDashboard() for all
 * state, loading, polling and actions, renders the non-dashboard
 * states (deleted / error / skeleton / host gate), and lays out
 * one focused component per section under ./dashboard/.
 * A section never fetches: it receives data + callbacks as props.
 *
 * PLACES (shape S8, plan §4.2): five real panelled places —
 * Overview · Guests · Hall · Door · Share — one visible at a
 * time, off capabilities absent. Facts in dashboardPlaces.ts
 * (single source; host menu derives from it), rendering in
 * DashboardPlace.tsx. Legacy anchors resolve into their place.
 */
import { useMemo } from "react";
import { getHostSecret } from "@/lib/host-client";
import { ErrorNotice } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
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
import { isConfirmationOccasion, isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import CoupleHub from "./dashboard/CoupleHub";
import DemoBanner from "./DemoBanner";
import HallMapSection from "./dashboard/HallMapSection";
import DashboardPlace, { useDashboardPlace } from "./dashboard/DashboardPlace";
import HostMenu from "./host-menu/HostMenu";
import {
  placeNeedCounts, type DashboardPlaceId, type PlaceCaps,
} from "./dashboard/dashboardPlaces";
import { AccessRoleBanner, DashboardSkeleton, DeletedView, LoadErrorView } from "./dashboard/DashboardStates";
export default function Dashboard({ eventId, isDemo = false, publishHref = null }: {
  eventId: string;
  /** True only for the hosted demo event — shows the "Reset demo" button. */
  isDemo?: boolean;
  /** Server-resolved publish entry (funnel on + draft), else null. */
  publishHref?: string | null;
}) {
  const d = useDashboard(eventId);
  const { dict } = useLang();
  // S8 places: capabilities from data, badges as before.
  const needs = useMemo(
    () =>
      placeNeedCounts({
        guests: d.data?.guests ?? [],
        seatRequests: d.seatRequests,
        hasSeating: d.seating,
      }),
    [d.data?.guests, d.seatRequests, d.seating],
  );
  const e0 = d.data?.event;
  const hasHall = d.data?.venue != null;
  const hasDoor = e0 != null && !isSimpleConfirmation({
    eventType: e0.eventType, doorMode: e0.doorMode,
    hasSeating: d.seating, mealCount: e0.mealOptions.length,
  });
  // Primitive deps: caps identity changes only when a capability
  // flips, never on poll — the place hook keys off it.
  const caps: PlaceCaps = useMemo(
    () => ({ hasHall, hasSeating: d.seating, hasDoor }),
    [hasHall, d.seating, hasDoor],
  );
  const place = useDashboardPlace(caps);
  const calm = useHostCalm(eventId);

  if (d.deleted) return <DeletedView eventName={d.deleted.eventName} />;
  if (d.error && !d.data) return <LoadErrorView error={d.error} onRetry={() => void d.load()} />;
  if (!d.data) return <DashboardSkeleton />;

  if (!d.data.host) {
    return (
      <HostGate eventId={eventId} hasHostSecret={d.data.hasHostSecret}
        invalidLink={getHostSecret(eventId) !== null}
        eventName={d.data.event.name} onUnlock={() => d.load()} />
    );
  }

  if (!d.theme) return <DashboardSkeleton />;
  const theme = d.theme;
  const { event, venue, tables, stats, guests } = d.data;
  const simpleConfirmation = isSimpleConfirmation({
    eventType: event.eventType, doorMode: event.doorMode,
    hasSeating: d.seating, mealCount: event.mealOptions.length,
  });
  const hubShown = isConfirmationOccasion(event.eventType);
  // One gold next step per place (Waheed), existing words only.
  const readiness = eventReadiness({
    linkMode: event.linkMode, generalLinkOpens: event.generalLinkOpens,
    hasSeating: d.seating, simpleConfirmation,
    phase: eventPhase(event.date, new Date()), isDemo,
    seatRequests: d.seatRequests, guests,
  });
  const nextSteps: Record<DashboardPlaceId, { href: string; label: string } | null> = {
    // Readiness owns Overview's gold next step when it shows one.
    overview: readiness?.nextId ? null : needs.guests > 0
      ? { href: "#place-guests", label: dict.menuGuests }
      : { href: "#place-share", label: dict.menuShare },
    guests: { href: "#place-share", label: dict.menuShare },
    hall: caps.hasDoor
      ? { href: "#place-door", label: dict.menuDoor }
      : { href: "#place-guests", label: dict.menuGuests },
    door: { href: `/door?event=${eventId}`, label: dict.doorCheckIn },
    share: { href: "#links", label: dict.invitationLinks },
  };
  const placeProps = (placeId: DashboardPlaceId) => ({
    placeId,
    active: place.active === placeId,
    needCount: needs[placeId],
    nextStep: nextSteps[placeId],
  });

  return (
    <>
    {/* Menu outside <main>: .rise transform vs fixed bar/rail. */}
    <HostMenu eventName={event.name} settingsHref={d.settingsHref}
      duplicateHref={d.duplicateHref} needs={needs} caps={caps}
      activePlace={place.active} />
    <main
      className="host-interior chrome-bg rise min-h-screen px-4 ai-icon-safe-area host-menu-safe-area pt-5 sm:px-6 lg:ps-72 lg:pt-8"
    >
      <div className="host-shell pb-16">
        <DashboardHeader event={event} venue={venue} theme={theme}
          settingsHref={d.settingsHref} duplicateHref={d.duplicateHref} isDemo={isDemo}
          hubShown={hubShown} />
        {isDemo && <DemoBanner eventId={eventId} />}
        {/* S7 hub; header slim so names/date/place appear once. */}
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

        <DashboardPlace {...placeProps("overview")}>
          {/* Declutter r3 exceptions-first: what needs the host
              leads Overview; readiness + assistant follow. */}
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

          <EventReadiness eventId={eventId} readiness={readiness} />
          <AiJourneyStrip scope="dashboard" eventId={eventId} producerHref="#exception-inbox" />
          <div className="host-tonight-grid host-tonight-grid-even">
          {stats && <MealCounts event={event} stats={stats} theme={theme} />}
          <CateringFreeze event={event} guests={guests} theme={theme}
            hasSeating={d.seating} freeze={calm.freeze} busy={calm.busy}
            onFreeze={() => void calm.act("freeze", d.seating)}
            onUnfreeze={() => void calm.act("unfreeze")} />
          </div>

          {/* No door: helpers stay reachable here (else Door place). */}
          {!caps.hasDoor && (
            <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />
          )}
          {/* Declutter r2: account is summary-then-detail in
              Overview — exceptions/numbers lead, sign-in waits
              one tap (premium-SaaS progressive disclosure). */}
          <details data-overview-account-details className="mt-6">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
              {dict.accountTitle}
            </summary>
            <AccountPanel event={event} theme={theme} isDemo={isDemo} />
          </details>
        </DashboardPlace>

        <DashboardPlace {...placeProps("guests")}>
          {d.seating && <ApprovalQueue eventId={eventId} theme={theme} onCountChange={d.handleSeatRequests} refreshSignal={d.approvalRefresh} />}

          <SendQueue event={event} guests={guests} reminded={d.reminded}
            onApprove={(id) => d.guestAction(id, "approve")}
            onRemind={(id) => d.guestAction(id, "remind")}
            onInviteSent={(id) => d.guestAction(id, "invite-sent")} theme={theme} hasSeating={d.seating} />
          <NightReport event={event} guests={guests} theme={theme} />

          <AccessRequests guests={guests} theme={theme} />
        </DashboardPlace>

        {/* Hall only with a venue; look-only without tables. */}
        {caps.hasHall && venue && (
          <DashboardPlace {...placeProps("hall")}>
            <HallMapSection eventId={eventId} venue={venue} tables={tables} hallSections={event.hallSections}
              seats={d.data.seats} theme={theme} assignGuestId={d.assignGuestId}
              selectedSeatId={d.selectedSeatId} onSeatClick={d.onSeatClick}
              layoutLocked={d.data.layoutLocked} showSampleLegend={isDemo} />
            {d.seating && (
              <SeatingSections d={d} eventId={eventId} guests={guests} tables={tables} theme={theme} />
            )}
          </DashboardPlace>
        )}

        {/* Door only when a door runs — no ghost anywhere. */}
        {caps.hasDoor && (
          <DashboardPlace {...placeProps("door")}>
            {stats && (
              <p className="chrome-ink-2 mt-4 text-sm font-semibold" data-door-counts>
                {dict.doorProgressCount
                  .replace("{arrived}", String(stats.arrived))
                  .replace("{expected}", String(stats.confirmed))}
              </p>
            )}
            <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">
              {event.doorMode === "name-list" ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
            </p>
            <DoorSetupChecklist event={event} theme={theme} simpleConfirmation={simpleConfirmation} />
            <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />
          </DashboardPlace>
        )}

        <DashboardPlace {...placeProps("share")}>
          <LinksPanel event={event} guests={guests} waitingCount={d.waitingApprovalCount} onInviteSent={(id) => d.guestAction(id, "invite-sent")}
            resends={d.data.resends ?? []} theme={theme} busy={d.busy}
            onPatchSettings={d.patchSettings} hasSeating={d.seating} />
          <PrintSection event={event} guests={guests} tables={tables} theme={theme} hasSeating={d.seating}
            lastPrint={calm.lastPrint} onPrintPack={() => calm.act("print")} />

          <TemplatesSection eventId={eventId} eventName={event.name} theme={theme} />
        </DashboardPlace>
      </div>
    </main>
    </>
  );
}
