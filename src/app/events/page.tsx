/**
 * Bare /events (check10-A) — was a bare 404. Events live on the
 * organizer home ("My events", with the new-event next step), so
 * the bare plural lands there instead of stranding the visitor.
 * A soft redirect, not permanent: if a real listing ever earns
 * this address, no cached 308 stands in its way.
 */
import { redirect } from "next/navigation";

export default function EventsIndexPage() {
  redirect("/home");
}
