/** Shaped route skeleton (clarity slice C, audit F7) — see RouteSkeleton. */
import RouteSkeleton from "@/components/shared/RouteSkeleton";
import OrganizerShell from "@/components/organizer/OrganizerShell";

export default function Loading() {
  return <OrganizerShell><RouteSkeleton variant="dashboard" /></OrganizerShell>;
}
