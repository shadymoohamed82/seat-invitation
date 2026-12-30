/** Shaped route skeleton — see RouteSkeleton. */
import RouteSkeleton from "@/components/shared/RouteSkeleton";
import OrganizerShell from "@/components/organizer/OrganizerShell";

export default function Loading() {
  return <OrganizerShell><RouteSkeleton variant="integrations" /></OrganizerShell>;
}
