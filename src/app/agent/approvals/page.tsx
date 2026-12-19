import { redirect } from "next/navigation";

/**
 * Legacy door (shape S6): exact-change approvals wait in the
 * Prepared-for-you room's Waiting zone. Old links land there,
 * never a dead end; the room owns gates and sign-in honesty.
 */
export default function AgentApprovalsPage() {
  redirect("/prepared#waiting");
}
