import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { DEMO_EVENT_ID } from "@/features/events";
import { getOrganizerProfile } from "@/features/organizer";
import { listBuiltInVenues } from "@/features/seating";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import NewEventForm from "@/components/NewEventForm";
import { localizedHref } from "@/lib/shared/public-lang";
import { AiAssistantRegistration } from "@/features/ai-assistant";
import { toTablePreviews, type TablePreview } from "@/lib/shared/table-preview";
import type { OrganizerEventDefaults } from "@/lib/shared/new-event-presets";
import {
  isPersonaId,
  personaForStarterId,
  personaStarterId,
} from "@/lib/shared/persona-front-door";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.newEvent} — ${dict.brand}` };
}

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; persona?: string }>;
}) {
  // v2.4.1 (item 4, root fix part 2): the picker must NEVER receive a
  // custom venue — not even as a prop. The v2.4 fix removed the
  // "Saved halls" section, but the full venues array was still passed
  // to the form: the name leaked into the RSC flight payload, and the
  // main picker (filter: layout === shape) rendered the custom hall
  // as a visible, selectable card. Filtering here, server-side, closes
  // both holes at once; the form's own filter is the second layer.
  const venues = await listBuiltInVenues();
  // The layout preview the host sees in the picker is drawn from the
  // same layout data the booking engine uses — the layout IS the venue.
  // Each venue gets its OWN layout (round tables vs cinema rows), so
  // the cards show genuinely different maps (v1.2). A custom venue
  // (v2.3) draws its stored generated map.
  //
  // S-14: table-only previews — the RSC payload used to embed ~800
  // seat objects (458 kB HTML) the picker never renders (it draws
  // tables; dots come from index + seat count). Only the table shape
  // crosses the boundary now; StepShape/StepLook re-expand the FREE
  // seats client-side (shared/table-preview.ts), pixel-identical.
  const layouts: Record<string, TablePreview[]> = {};
  for (const venue of venues) {
    layouts[venue.id] = toTablePreviews(layoutTablesForVenue(venue));
  }
  // Template library (Variant 2): the picker lists the signed-in
  // account's templates. An anonymous visitor has no library — and
  // the picker's bare GET /api/templates can only 401 for them,
  // which logs a console error on the page. Resolve the session
  // here, server-side (the session cookie is httpOnly, so the
  // client cannot read it), and pass the answer down so the picker
  // never fires the pointless fetch. Secret-link hosts are
  // unaffected: the picker's ?template= pre-select fetches with the
  // event secret, not the account list.
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  // Step 2 (integration round, W1 — server-side): the session is
  // already resolved here, so the signed-in organizer's saved
  // defaults ride down as the form's initial state — no client
  // fetch, and an anonymous visitor never fires a doomed 401 (no
  // profile → no defaults → today's behaviour exactly). They arrive
  // with the first render, before any host edit or template fetch
  // can resolve, so there is no late application to race (W7).
  // Only the three wired fields ride here: language is PARKED
  // (D1 — no per-event language exists), and the logo never rides
  // (the full profile is host-only data; only its defaults cross).
  const profile = session
    ? await getOrganizerProfile(session.account.id)
    : null;
  const defaults: OrganizerEventDefaults = {
    defaultVenueId: profile?.defaultVenueId ?? null,
    defaultMealOptions: profile?.defaultMealOptions ?? null,
    defaultMealOptionsAr: profile?.defaultMealOptionsAr ?? null,
    defaultDoorMode: profile?.defaultDoorMode ?? null,
  };
  // Declutter: arriving through a persona door keeps that door's
  // focus — the form shows only that world first (other setups,
  // kinds and halls behind deliberate reveals; no demo bleed).
  const { template, persona: rawPersona } = await searchParams;
  const persona =
    personaForStarterId(template) ??
    (isPersonaId(rawPersona) ? rawPersona : null);
  // Market journey: arriving with a specific occasion starter
  // (engagement/henna…) focuses THAT starter — focusing the
  // persona's lead (wedding) hid the very template they tapped.
  const focusStarterKey =
    template && personaForStarterId(template)
      ? template
      : persona
        ? personaStarterId(persona)
        : null;
  return (
    <>
      <AiAssistantRegistration pageKind="new" pageName={dict.newEvent} />
      <NewEventForm
        persona={persona}
        focusStarterKey={focusStarterKey}
        venues={venues}
        layouts={layouts}
        signedIn={session !== null}
        defaults={defaults}
        demoHref={localizedHref(`/events/${DEMO_EVENT_ID}`, lang)}
        demoDuplicateHref={localizedHref(`/events/${DEMO_EVENT_ID}/duplicate`, lang)}
        publishFunnelEnabled={accessFunnelEnabled()}
      />
    </>
  );
}
