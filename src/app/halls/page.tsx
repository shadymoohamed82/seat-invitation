/**
 * Bare /halls (check10-A) — was a bare 404. "My halls" lives on
 * the organizer home beside My events (build-a-hall is its next
 * step there), so the bare plural lands there — never straight
 * into the builder, which would force creation on someone who
 * only wanted to see their halls. Soft redirect, not permanent.
 */
import { redirect } from "next/navigation";

export default function HallsIndexPage() {
  redirect("/home");
}
