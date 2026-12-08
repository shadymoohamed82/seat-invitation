import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { getEvent } from "@/lib/events";
import { getVenue, listBuiltInVenues } from "@/lib/venues";
import SettingsForm from "@/components/SettingsForm";
import DeadlineDispositionForm from "@/components/DeadlineDispositionForm";
import IdentityOverridesSection from "@/components/settings/IdentityOverridesSection";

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
  // Theme choices come from the venues (each venue has its own theme);
  // the host picks one or keeps the venue's own.
  // v2.5 (A12): built-ins + THIS event's own venue ONLY. The old code
  // passed listVenues() — every custom hall on the database, so the
  // theme picker showed other events' venues ("My hall - 110 seats",
  // "QA Hall", "The Summit Hall"). A host must never see another
  // event's hall here.
  const venues = await listBuiltInVenues();
  const event = await getEvent(id);
  if (event) {
    const own = await getVenue(event.venueId);
    if (own && !venues.some((v) => v.id === own.id)) venues.push(own);
  }
  return (
    <>
      <SettingsForm eventId={id} venues={venues} />
      {/* Full-team round, Phase 2, feature #3 — the deadline
          disposition lives here, under the dial in SettingsForm
          (which another worker owns, so this is a sibling section,
          not an edit to it). Rendered only once the event loads. */}
      {event && (
        <div className="mx-auto max-w-3xl px-4">
          <DeadlineDispositionForm
            eventId={id}
            initialValue={event.deadlineDisposition ?? "decline"}
            baseTheme={
              event.themeOverride ??
              venues.find((v) => v.id === event.venueId)?.theme ??
              venues[0].theme
            }
          />
        </div>
      )}
      {/* Phase 4, O5 — the per-event organizer-identity overrides
          (host line, host name, mark) + the "what the guest sees"
          preview. A sibling section like the disposition form
          above, not an edit to SettingsForm (which another worker
          owns). Rendered only once the event loads. */}
      {event && (
        <IdentityOverridesSection
          eventId={id}
          eventName={event.name}
          baseTheme={
            event.themeOverride ??
            venues.find((v) => v.id === event.venueId)?.theme ??
            venues[0].theme
          }
        />
      )}
    </>
  );
}
