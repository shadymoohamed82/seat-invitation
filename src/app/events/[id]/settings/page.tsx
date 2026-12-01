import { listVenues } from "@/lib/venues";
import SettingsForm from "@/components/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Theme choices come from the venues (each venue has its own theme);
  // the host picks one or keeps the venue's own.
  const venues = listVenues();
  return <SettingsForm eventId={id} venues={venues} />;
}
