/** Shaped route skeleton (design-depth2) — see RouteSkeleton. */
import RouteSkeleton from "@/components/shared/RouteSkeleton";
import OrganizerShell from "@/components/organizer/OrganizerShell";
import cmd from "@/components/organizer/command-center.module.css";

export default function Loading() {
  return <OrganizerShell><div className={cmd.root}><RouteSkeleton variant="profile" /></div></OrganizerShell>;
}
