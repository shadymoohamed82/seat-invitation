/**
 * Bare /invite (check10-A) — was a bare 404. A guest who lands
 * here has no invitation link in hand, so the one helpful next
 * step is finding it again: /invite/recover. No event is listed
 * or guessed, no price or lock copy — the guest world stays
 * pure. Soft redirect, not permanent.
 */
import { redirect } from "next/navigation";

export default function InviteIndexPage() {
  redirect("/invite/recover");
}
