import { redirect } from "next/navigation";

/**
 * Legacy door (shape S6): reminders live in the one
 * Prepared-for-you room now. Old links land in Watching, never
 * a dead end; the room itself owns gates and sign-in honesty.
 */
export default function AutomationPage() {
  redirect("/prepared#watching");
}
