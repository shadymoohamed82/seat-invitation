import { redirect } from "next/navigation";

/**
 * Legacy door (shape S6): the assistant lives in the one
 * Prepared-for-you room now. Old links land in Waiting, never
 * a dead end; the room itself owns gates and sign-in honesty.
 */
export default function AgentPage() {
  redirect("/prepared#waiting");
}
