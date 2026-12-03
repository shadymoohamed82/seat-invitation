import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { listBuiltInVenues } from "@/lib/venues";
import { layoutTablesForVenue } from "@/lib/events";
import type { TableWithSeats } from "@/lib/types";
import NewEventForm from "@/components/NewEventForm";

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
  const layouts: Record<string, TableWithSeats[]> = {};
  for (const venue of venues) {
    layouts[venue.id] = layoutTablesForVenue(venue);
  }
  return <NewEventForm venues={venues} layouts={layouts} />;
}
