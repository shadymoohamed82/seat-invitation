import { notFound } from "next/navigation";
import { getEvent } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { listGuests } from "@/lib/guests";
import DuplicateForm from "@/components/DuplicateForm";

export const dynamic = "force-dynamic";

/** Duplicate a finished event — the date-review step (v1.4). */
export default async function DuplicatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const event = getEvent(id);
  if (!event) notFound();
  const venue = getVenue(event.venueId);
  const guests = listGuests(id);
  return <DuplicateForm event={event} venue={venue} guestCount={guests.length} />;
}
