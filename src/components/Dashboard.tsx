"use client";

/** Host dashboard — thin composer. useDashboard() owns state/polling/
 * actions; ./dashboard/ sections never fetch. Four rooms — Home ·
 * Guests · Invitation · Night (data-gated); off = absent. */
import { useMemo } from "react";
import Link from "next/link";
import { getHostSecret } from "@/lib/host-client";
import { ErrorNotice } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import HostGate from "./dashboard/HostGate";
import StatsSection, { NightHeadlineLine, StaleDataLine } from "./dashboard/StatsSection";
import MealCounts from "./dashboard/MealCounts";
import LinksPanel from "./dashboard/LinksPanel";
import NightReport from "./dashboard/NightReport";
import HostAccessPanel from "./dashboard/HostAccessPanel";
import ExceptionInbox from "./dashboard/ExceptionInbox";
import CateringFreeze from "./dashboard/CateringFreeze";
import { useHostCalm } from "./dashboard/useHostCalm";
import { eventPhase } from "@/lib/shared/host-calm";
import PrintSection from "./dashboard/PrintSection";
import ApprovalQueue from "./dashboard/ApprovalQueue";
import DoorSetupChecklist from "./dashboard/DoorSetupChecklist";
import SeatingSections from "./dashboard/SeatingSections";
import PublishDraftBanner from "./dashboard/PublishDraftBanner";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { useDashboard } from "./dashboard/useDashboard";
import DashboardHeader from "./dashboard/DashboardHeader";
import DemoBanner from "./DemoBanner";
import HallMapSection from "./dashboard/HallMapSection";
import DashboardPlace, { RoomMore, useDashboardPlace, useMountedWhenActive } from "./dashboard/DashboardPlace";
import PhaseLine from "./dashboard/PhaseLine";
import HallSeatingFold from "./dashboard/HallSeatingFold";
import InvitationRoom from "./dashboard/InvitationRoom";
import GuestManager from "./GuestManager";
import GuestsSummary from "./guests/GuestsSummary";
import DoorCredentialPanel from "./dashboard/DoorCredentialPanel";
import NightVerdict, { doorPinSetOf, nightReadiness } from "./dashboard/NightReadiness";
import { nightVisible } from "./dashboard/dashboardPlaces";
import HostMenu from "./host-menu/HostMenu";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import WorkGround from "@/components/organizer/WorkGround";
import { RoomSettings, OptionalNightSettings } from "./dashboard/RoomSettings";
import {
  homeFactLine, placeNeedCounts, placeNextSteps, type DashboardPlaceId, type PlaceCaps,
} from "./dashboard/dashboardPlaces";
import { AccessRoleBanner, DashboardSkeleton, DeletedView, LoadErrorView, SavedFeedback } from "./dashboard/DashboardStates";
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
  const needs = useMemo(() => placeNeedCounts({
    guests: d.data?.guests ?? [], seatRequests: d.seatRequests, hasSeating: d.seating,
  }), [d.data?.guests, d.seatRequests, d.seating]);
  const e0 = d.data?.event;
  const hasHall = d.data?.venue != null;
  const hasDoor = e0 != null && !isSimpleConfirmation({
    eventType: e0.eventType, doorMode: e0.doorMode,
    hasSeating: d.seating, mealCount: e0.mealOptions.length,
  });
  // Primitive deps: caps identity flips only with a capability, never on poll.
  const hasMeals = (e0?.mealOptions.length ?? 0) > 0;
  const caps: PlaceCaps = useMemo(() => ({ hasHall, hasSeating: d.seating, hasDoor, hasMeals }),
    [hasHall, d.seating, hasDoor, hasMeals]);
  const place = useDashboardPlace(caps);
  // Guest manager mounts on first Guests visit, then stays.
  const guestsVisited = useMountedWhenActive(place.active === "guests");
  const calm = useHostCalm(eventId);

  if (d.deleted) return <OrganizerShell><DeletedView eventName={d.deleted.eventName} /></OrganizerShell>;
  if (d.error && !d.data) return <OrganizerShell><LoadErrorView error={d.error} onRetry={() => void d.load()} /></OrganizerShell>;
  if (!d.data) return <DashboardSkeleton />;

  if (!d.data.host) {
    return (
      <OrganizerShell><HostGate eventId={eventId} hasHostSecret={d.data.hasHostSecret}
        invalidLink={getHostSecret(eventId) !== null}
        eventName={d.data.event.name} onUnlock={() => d.load()} /></OrganizerShell>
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
  const nextSteps = placeNextSteps({
    phase, hasDoor: caps.hasDoor, eventId, labels: dict,
  });
  // One print element, Home XOR Night (door-on print lives in Night's More).
  const printSection = <PrintSection event={event} guests={guests} tables={tables} theme={theme}
    hasSeating={d.seating} lastPrint={calm.lastPrint} onPrintPack={() => calm.act("print")}
    calmError={calm.error} onCalmRetry={calm.retry} />;
  // Stale named in every room (Home via StatsSection); silent while fresh.
  const staleLine = <StaleDataLine lastUpdatedAt={d.lastUpdatedAt} pollStale={d.pollStale}
    onRetry={() => void d.load()} staleOnly />;
  // One report element, Home XOR Night (door-on report lives with the night).
  const nightReport = <NightReport event={event} guests={guests} theme={theme} />;
  const placeProps = (placeId: DashboardPlaceId) => ({
    placeId,
    active: place.active === placeId,
    needCount: needs[placeId],
    // Home/Invitation/Night primaries live in-body (gold / sticky
    // Share / gold Open-the-door), so no small header voice.
    nextStep: null,
  });
  const homePrimary = nextSteps.home!;

  const night = stats ? nightReadiness({ phase, arrived: stats.arrived, expected: stats.confirmed }) : null;
  return (
    <OrganizerShell><WorkGround>
    {/* Menu outside <main>: fixed bar/rail vs page flow. First paint never washes out — no whole-page opacity entrance. */}
    <HostMenu eventName={event.name} settingsHref={d.settingsHref}
      duplicateHref={d.duplicateHref} needs={needs} caps={caps}
      activePlace={place.active} />
    <main
      className="host-interior chrome-bg min-h-screen px-4 ai-icon-safe-area host-menu-safe-area pt-5 sm:px-6 lg:ps-72 lg:pt-8"
    >
      <div className="host-shell pb-16">
        <DashboardHeader event={event} venue={venue} theme={theme}
          settingsHref={d.settingsHref} duplicateHref={d.duplicateHref} isDemo={isDemo} />
        {isDemo && <DemoBanner eventId={eventId} />}
        <AccessRoleBanner callerRole={d.data.callerRole} isDemo={isDemo} />
        {d.notice && (
          /* S6: failure named where the organizer is, not only at
             page top — sticky under the header while in a room. */
          <div className="sticky top-2 z-40">
            <ErrorNotice title={d.notice.title} reason={d.notice.reason}
              action={d.notice.action} onDismiss={d.dismissNotice} />
          </div>
        )}
        {publishHref && <PublishDraftBanner href={publishHref} />}
        {!d.notice && <SavedFeedback savedAt={d.savedAt} />}

        {/* Today: verdict → fact → Needs-you → one primary → hall fold → More. */}
        <DashboardPlace {...placeProps("home")}
          verdict={
            <NightHeadlineLine stats={stats} eventDate={event.date}
              hasSeating={d.seating} fallback={<PhaseLine phase={phase} />} />
          }>
          {stats && <p data-home-fact-line className="chrome-ink-2 mt-1 text-sm leading-relaxed">{homeFactLine(stats, dict)}</p>}
          <ExceptionInbox guests={guests} seatRequests={d.seatRequests}
            eventDate={event.date} eventId={eventId}
            eventName={event.name} hasSeating={d.seating}
            vipUnseated={needs.home}
            shortfalls={d.seating && stats ? stats.shortfalls : []}
            freezeSnapshot={calm.freeze?.snapshot ?? null}
            onApprove={(id) => void d.guestAction(id, "approve")}
            onWalkin={(id, action) => void d.walkinAction(id, action)} />
          <Link href={homePrimary.href} data-home-primary
            className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold tracking-wide">
            {homePrimary.label}
          </Link>
          {stats && (
            <StatsSection stats={stats} lastUpdatedAt={d.lastUpdatedAt}
              pollStale={d.pollStale} onRetry={() => void d.load()} />
          )}
          {!stats && staleLine}
          {/* Hall + seating: one fold, legacy hashes open it. */}
          {(caps.hasHall || d.seating) && (
            <HallSeatingFold>
              {caps.hasHall && venue && (
                <HallMapSection eventId={eventId} venue={venue} tables={tables} hallSections={event.hallSections}
                  seats={d.data.seats} theme={theme} assignGuestId={d.assignGuestId}
                  selectedSeatId={d.selectedSeatId} onSeatClick={d.onSeatClick}
                  layoutLocked={d.data.layoutLocked} showSampleLegend={isDemo} />
              )}
              {d.seating && (
                <SeatingSections d={d} eventId={eventId} guests={guests} tables={tables} theme={theme} />
              )}
            </HallSeatingFold>
          )}
          <RoomMore settingsRoom="home" dataAttr="data-home-more"
            alsoRooms={!caps.hasDoor ? ["night"] : []}
            extraIds={!caps.hasDoor
              ? ["print-plan", "print-cards", "print-pack", "night-report", "night-pin"]
              : []}>
            {!caps.hasDoor && (
              <OptionalNightSettings caps={caps} onOpenGuests={() => place.setActive("home")}
                eventId={eventId} isDemo={isDemo} simpleConfirmation={simpleConfirmation} />
            )}
            {!caps.hasDoor && printSection}
            {!caps.hasDoor && nightReport}
            <RoomSettings room="home" active={place.active === "home"} eventId={eventId} isDemo={isDemo} />
          </RoomMore>
        </DashboardPlace>

        {/* Guests: seat strip → one list (Add beside search, row actions) → meals → More. */}
        <DashboardPlace {...placeProps("guests")}
          verdict={guests.length > 0 ? <GuestsSummary guests={guests} /> : undefined}>
          {staleLine}
          {d.seating && <ApprovalQueue eventId={eventId} theme={theme} onCountChange={d.handleSeatRequests} refreshSignal={d.approvalRefresh} active={place.active === "guests"} />}
          {guestsVisited && (
            <GuestManager eventId={eventId} isDemo={isDemo} embedded
              hasSeating={d.seating} reminded={d.reminded}
              onRemind={(id) => void d.guestAction(id, "remind")}
              onInviteSent={(id) => void d.guestAction(id, "invite-sent")} />
          )}
          {caps.hasMeals && stats && (
            <div data-guests-meals-strip>
              <MealCounts event={event} stats={stats} theme={theme} />
              <CateringFreeze event={event} guests={guests} theme={theme}
                hasSeating={d.seating} freeze={calm.freeze} busy={calm.busy}
                calmError={calm.error} onCalmRetry={calm.retry}
                onFreeze={() => void calm.act("freeze", d.seating)}
                onUnfreeze={() => void calm.act("unfreeze")} />
            </div>
          )}
          <RoomMore settingsRoom="guests" dataAttr="data-guests-more">
            <RoomSettings room="guests" active={place.active === "guests"} eventId={eventId} isDemo={isDemo} />
          </RoomMore>
        </DashboardPlace>

        {/* Invitation: preview → Share → editor in More. */}
        <DashboardPlace {...placeProps("invitation")}>
          {staleLine}
          <InvitationRoom eventId={eventId}>
            <LinksPanel event={event} guests={guests} waitingCount={d.waitingApprovalCount} onInviteSent={(id) => d.guestAction(id, "invite-sent")}
              resends={d.data.resends ?? []} theme={theme} busy={d.busy}
              onPatchSettings={d.patchSettings} hasSeating={d.seating} />
          </InvitationRoom>
          <RoomMore settingsRoom="invitation" dataAttr="data-invitation-more">
            <RoomSettings room="invitation" active={place.active === "invitation"} eventId={eventId} isDemo={isDemo} />
          </RoomMore>
        </DashboardPlace>

        {/* Night: only when the door is on — no ghost room. */}
        {nightVisible(caps) && (
          <DashboardPlace {...placeProps("night")}
            verdict={stats ? <NightVerdict phase={phase} arrived={stats.arrived} expected={stats.confirmed} /> : undefined}>
            {staleLine}
            {night?.state === "not-ready" ? (
              <>
                <a href="#place-guests" data-night-primary
                  className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold tracking-wide">
                  {dict.menuGuests}
                </a>
                <Link href={`/door?event=${eventId}`} data-night-door-quiet
                  className="btn-secondary mt-2 flex min-h-11 w-full items-center justify-center rounded-full px-5 py-2 text-sm font-semibold">
                  {dict.homeOpenDoor}
                </Link>
              </>
            ) : (
              <Link href={`/door?event=${eventId}`} data-night-primary
                className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold tracking-wide">
                {dict.homeOpenDoor}
              </Link>
            )}
            <DoorCredentialPanel eventId={eventId} pinSet={doorPinSetOf(event)} />
            <DoorSetupChecklist event={event} theme={theme} simpleConfirmation={simpleConfirmation} />
            <RoomMore settingsRoom="night" dataAttr="data-night-more"
              extraIds={["print-plan", "print-cards", "print-pack", "night-report", "dashboard-access"]}>
              <HostAccessPanel event={event} theme={theme} isDemo={isDemo} deputyName={d.data.deputy?.name ?? null} />
              {printSection}
              {nightReport}
              <RoomSettings room="night" active={place.active === "night"} eventId={eventId} isDemo={isDemo} />
            </RoomMore>
          </DashboardPlace>
        )}
      </div>
    </main>
    </WorkGround></OrganizerShell>
  );
}
