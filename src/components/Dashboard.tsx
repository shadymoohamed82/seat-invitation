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
 * PLACES (shape S8, plan §4.2): four rooms —
 * Home · Guests · Invitation · Night (Night data-gated) — one visible at a
 * time, off capabilities absent. Facts in dashboardPlaces.ts
 * (single source; host menu derives from it), rendering in
 * DashboardPlace.tsx. Legacy anchors resolve into their place.
 */
import { useEffect, useMemo, useState } from "react";
import { getHostSecret } from "@/lib/host-client";
import { ErrorNotice } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import HostGate from "./dashboard/HostGate";
import StatsSection, { nightHeadline } from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import SendQueue from "./dashboard/SendQueue"; import NightReport from "./dashboard/NightReport";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import ExceptionInbox from "./dashboard/ExceptionInbox";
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
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import DemoBanner from "./DemoBanner";
import HallMapSection from "./dashboard/HallMapSection";
import DashboardPlace, { useDashboardPlace } from "./dashboard/DashboardPlace";
import RoomDoors, { PhaseLine } from "./dashboard/RoomDoors";
import InvitationRoom from "./dashboard/InvitationRoom";
import GuestManager from "./GuestManager";
import DoorCredentialPanel from "./dashboard/DoorCredentialPanel";
import { nightVisible } from "./dashboard/dashboardPlaces";
import HostMenu from "./host-menu/HostMenu";
import { RoomSettings, OptionalNightSettings } from "./dashboard/RoomSettings";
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
  const hasMeals = (e0?.mealOptions.length ?? 0) > 0;
  const caps: PlaceCaps = useMemo(
    () => ({ hasHall, hasSeating: d.seating, hasDoor, hasMeals }),
    [hasHall, d.seating, hasDoor, hasMeals],
  );
  const place = useDashboardPlace(caps);
  // Transform3: the guest manager lives in the Guests room,
  // mounted on first visit and kept (paste draft/selection
  // survive room switches; the dashboard home stays light).
  const [guestsVisited, setGuestsVisited] = useState(false);
  useEffect(() => {
    if (place.active === "guests") setGuestsVisited(true);
  }, [place.active]);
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
  const phase = eventPhase(event.date, new Date());
  const nextSteps: Record<DashboardPlaceId, { href: string; label: string } | null> = {
    home: needs.guests > 0
      ? { href: "#place-guests", label: dict.menuGuests }
      : { href: "#place-invitation", label: dict.menuInvitation },
    guests: { href: "#place-invitation", label: dict.menuInvitation },
    invitation: { href: "#links", label: dict.invitationLinks },
    night: caps.hasDoor ? { href: `/door?event=${eventId}`, label: dict.doorCheckIn } : null,
  };
  const printSection = renderPrintSection(event, guests, tables, theme, d.seating, calm);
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
          settingsHref={d.settingsHref} duplicateHref={d.duplicateHref} isDemo={isDemo} />
        {isDemo && <DemoBanner eventId={eventId} />}
        <AccessRoleBanner callerRole={d.data.callerRole} isDemo={isDemo} />
        {d.notice && (
          <ErrorNotice title={d.notice.title} reason={d.notice.reason}
            action={d.notice.action} onDismiss={d.dismissNotice} />
        )}
        {publishHref && <PublishDraftBanner href={publishHref} />}

        {/* Home: phase, ONE Needs-you, counts once, room doors. */}
        <DashboardPlace {...placeProps("home")}>
          {(() => {
            const headline = stats ? nightHeadline({ invited: stats.invited, arrived: stats.arrived, declined: stats.declined, eventDate: event.date, hasSeating: d.seating }) : null;
            return headline ? (
              <p data-night-headline className="mt-4 text-[20px] font-semibold leading-snug">
                {headline.key === "nightBeginsIn" ? dict.nightBeginsIn.replace("{days}", String(headline.days)) : dict[headline.key]}
              </p>
            ) : <PhaseLine phase={phase} />;
          })()}
          <ExceptionInbox guests={guests} seatRequests={d.seatRequests}
            eventDate={event.date} theme={theme} eventId={eventId}
            eventName={event.name} hasSeating={d.seating}
            freezeSnapshot={calm.freeze?.snapshot ?? null}
            onApprove={(id) => void d.guestAction(id, "approve")}
            onRemind={(id) => void d.guestAction(id, "remind")}
            onWalkin={(id, action) => void d.walkinAction(id, action)} />
          {stats && (
            <StatsSection stats={stats} theme={theme} lastUpdatedAt={d.lastUpdatedAt}
              pollStale={d.pollStale} hasSeating={d.seating} eventDate={event.date} />
          )}
          <RoomDoors caps={caps} />
          {/* The hall lives Home (spec §5a/§7), door or no door. */}
          {caps.hasHall && venue && (
            <HallMapSection eventId={eventId} venue={venue} tables={tables} hallSections={event.hallSections}
              seats={d.data.seats} theme={theme} assignGuestId={d.assignGuestId}
              selectedSeatId={d.selectedSeatId} onSeatClick={d.onSeatClick}
              layoutLocked={d.data.layoutLocked} showSampleLegend={isDemo} />
          )}
          {d.seating && (
            <SeatingSections d={d} eventId={eventId} guests={guests} tables={tables} theme={theme} />
          )}
          {!caps.hasDoor && printSection}
          <RoomSettings room="home" active={place.active === "home"} eventId={eventId} isDemo={isDemo} />
        </DashboardPlace>

        <DashboardPlace {...placeProps("guests")}>
          {!caps.hasDoor && (
            <OptionalNightSettings caps={caps} onOpenGuests={() => place.setActive("guests")}
              eventId={eventId} isDemo={isDemo} simpleConfirmation={simpleConfirmation} />
          )}
          {guestsVisited && <GuestManager eventId={eventId} isDemo={isDemo} embedded />}
          {d.seating && <ApprovalQueue eventId={eventId} theme={theme} onCountChange={d.handleSeatRequests} refreshSignal={d.approvalRefresh} active={place.active === "guests"} />}
          <SendQueue event={event} guests={guests} reminded={d.reminded}
            onApprove={(id) => d.guestAction(id, "approve")}
            onRemind={(id) => d.guestAction(id, "remind")}
            onInviteSent={(id) => d.guestAction(id, "invite-sent")} theme={theme} hasSeating={d.seating} />
          <NightReport event={event} guests={guests} theme={theme} />
          <AccessRequests guests={guests} theme={theme} />
          {caps.hasMeals && stats && <MealCounts event={event} stats={stats} theme={theme} />}
          {caps.hasMeals && (
            <CateringFreeze event={event} guests={guests} theme={theme}
              hasSeating={d.seating} freeze={calm.freeze} busy={calm.busy}
              onFreeze={() => void calm.act("freeze", d.seating)}
              onUnfreeze={() => void calm.act("unfreeze")} />
          )}
          <RoomSettings room="guests" active={place.active === "guests"} eventId={eventId} isDemo={isDemo} />
        </DashboardPlace>

        {/* Invitation: real guest preview, data-true share, edit. */}
        <DashboardPlace {...placeProps("invitation")}>
          <InvitationRoom eventId={eventId} />
          <RoomSettings room="invitation" active={place.active === "invitation"} eventId={eventId} isDemo={isDemo} />
          <LinksPanel event={event} guests={guests} waitingCount={d.waitingApprovalCount} onInviteSent={(id) => d.guestAction(id, "invite-sent")}
            resends={d.data.resends ?? []} theme={theme} busy={d.busy}
            onPatchSettings={d.patchSettings} hasSeating={d.seating} />
          <TemplatesSection eventId={eventId} eventName={event.name} theme={theme} />
        </DashboardPlace>

        {/* Night only when the door is on — no ghost. */}
        {nightVisible(caps) && (
          <DashboardPlace {...placeProps("night")}>
            {caps.hasDoor && stats && (
              <p className="chrome-ink-2 mt-4 text-sm font-semibold" data-door-counts>
                {dict.doorProgressCount
                  .replace("{arrived}", String(stats.arrived))
                  .replace("{expected}", String(stats.confirmed))}
              </p>
            )}
            {caps.hasDoor && (
              <>
                <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">
                  {event.doorMode === "name-list" ? dict.doorCheckInWhatNameList : dict.doorCheckInWhat}
                </p>
                <DoorSetupChecklist event={event} theme={theme} simpleConfirmation={simpleConfirmation} />
                <DoorCredentialPanel eventId={eventId} />
                <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />
              </>
            )}
            {printSection}
            <RoomSettings room="night" active={place.active === "night"} eventId={eventId} isDemo={isDemo} />
          </DashboardPlace>
        )}
      </div>
    </main>
    </>
  );
}

/** One print element, rendered Home (doorless) XOR Night (door on). */
function renderPrintSection(
  event: Parameters<typeof PrintSection>[0]["event"],
  guests: Parameters<typeof PrintSection>[0]["guests"],
  tables: Parameters<typeof PrintSection>[0]["tables"],
  theme: Parameters<typeof PrintSection>[0]["theme"],
  hasSeating: boolean,
  calm: ReturnType<typeof useHostCalm>,
) {
  return (
    <PrintSection event={event} guests={guests} tables={tables} theme={theme} hasSeating={hasSeating}
      lastPrint={calm.lastPrint} onPrintPack={() => calm.act("print")} />
  );
}
