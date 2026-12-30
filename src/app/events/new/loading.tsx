/** Shaped route skeleton (design-depth2) — see RouteSkeleton. */
import RouteSkeleton from "@/components/shared/RouteSkeleton";
import OrganizerShell from "@/components/organizer/OrganizerShell";

export default function Loading() {
  return <OrganizerShell><RouteSkeleton variant="event-new" /></OrganizerShell>;
}
