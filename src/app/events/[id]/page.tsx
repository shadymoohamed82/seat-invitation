import Dashboard from "@/components/Dashboard";
import { DEMO_EVENT_ID } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Server-side check: the client bundle never imports the demo module
  // (it pulls in the database layer), so the flag crosses as a prop.
  return <Dashboard eventId={id} isDemo={id === DEMO_EVENT_ID} />;
}
