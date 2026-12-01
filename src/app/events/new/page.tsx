import { listVenues } from "@/lib/venues";
import { demoLayoutTables } from "@/lib/events";
import NewEventForm from "@/components/NewEventForm";

export const dynamic = "force-dynamic";

export default function NewEventPage() {
  const venues = listVenues();
  // The layout preview the host sees in the picker is drawn from the
  // same layout data the booking engine uses — the layout IS the venue.
  const layoutTables = demoLayoutTables();
  return <NewEventForm venues={venues} layoutTables={layoutTables} />;
}
