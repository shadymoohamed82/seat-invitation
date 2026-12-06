import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/host-accounts";
import { listBuiltInVenues } from "@/lib/venues";
import { layoutTablesForVenue } from "@/lib/events";
import NewEventForm from "@/components/NewEventForm";
import { toTablePreviews, type TablePreview } from "@/components/new-event/tablePreview";

export const dynamic = "force-dynamic";

// v2.5 (B): every page has its own title, in the active language.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return { title: `${dict.newEvent} — ${dict.brand}` };
}

export default async function NewEventPage() {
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
  // seats client-side (tablePreview.ts), pixel-identical.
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
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  return <NewEventForm venues={venues} layouts={layouts} signedIn={session !== null} />;
}
