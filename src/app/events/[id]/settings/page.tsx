import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { DEMO_EVENT_ID, getEvent } from "@/features/events";
import { getVenue, listBuiltInVenues } from "@/features/seating";
import SettingsForm from "@/components/SettingsForm";
import SettingsLegacyRedirect from "@/components/settings/SettingsLegacyRedirect";
import { EditAnytimeNote } from "@/components/SelfServeJourney";
import { isSimpleConfirmation } from "@/lib/shared/persona-defaults";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import {
  DeletedEventExit,
  UnknownEventExit,
  resolveUnknownEvent,
} from "@/app/_frame/CalmExit";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const event = await getEvent(id);
  return {
    title: event
      ? `${event.name} — ${dict.eventSettings}`
      : `${dict.eventSettings} — ${dict.brand}`,
  };
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Theme choices come from the venues (each venue has its own theme);
  // the host picks one or keeps the venue's own.
  // v2.5 (A12): built-ins + THIS event's own venue ONLY. The old code
  // passed listVenues() — every custom hall on the database, so the
  // theme picker showed other events' venues ("My hall - 110 seats",
  // "QA Hall", "The Summit Hall"). A host must never see another
  // event's hall here.
  // Check10-A: an unknown event gets the one calm labelled exit
  // here, server-side — never a client skeleton/gate for an event
  // that does not exist. Deleted keeps its own words; a failed
  // read falls through to the client shell's retry.
  const unknown = await resolveUnknownEvent(id);
  if (unknown.kind === "unknown") return <UnknownEventExit dict={dict} />;
  if (unknown.kind === "deleted")
    return <DeletedEventExit dict={dict} eventName={unknown.eventName} />;
  const venues = await listBuiltInVenues();
  const event = await getEvent(id);
  if (event) {
    const own = await getVenue(event.venueId);
    if (own && !venues.some((v) => v.id === own.id)) venues.push(own);
  }
  // Step 8 (F P6): the deadline-disposition form and the
  // organizer-identity overrides used to be sibling sections here;
  // they now render inside SettingsForm, grouped under the "After
  // the night" divider and directly under the Theme section. This
  // page only passes the venues (built-ins + the event's own).
  return (
    <>
      <AiAssistantRegistration pageKind="settings" pageName={dict.eventSettings} eventId={id} />
      {/* Transform3: guide card dead — rooms are the map.
          Old #settings-pin links land in Night (or Guests). */}
      <SettingsLegacyRedirect
        eventId={id}
        hasNight={
          event != null &&
          (event.venueId != null ||
            event.mealOptions.length > 0 ||
            !isSimpleConfirmation({
              eventType: event.eventType,
              doorMode: event.doorMode,
              hasSeating: false,
              mealCount: event.mealOptions.length,
            }))
        }
      />
      {/* Edit-anytime reassurance survives the guide card:
          editing updates the same guest link, lifetime by
          occasion — one quiet note, no map card. */}
      <section className="mx-auto mt-8 max-w-3xl px-4" aria-label={dict.journeyStepAnytime}>
        <EditAnytimeNote dict={dict} eventType={event?.eventType} />
      </section>
      <SettingsForm eventId={id} venues={venues} isDemo={id === DEMO_EVENT_ID} />
    </>
  );
}
