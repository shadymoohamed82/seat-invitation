import { listVenues } from "@/lib/venues";
import { layoutTablesForVenue } from "@/lib/events";
import type { TableWithSeats } from "@/lib/types";
import NewEventForm from "@/components/NewEventForm";

export const dynamic = "force-dynamic";

export default function NewEventPage() {
  const venues = listVenues();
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
