import { NextRequest } from "next/server";
import { getEvent } from "@/features/events";
import { buildGuestCsv } from "@/features/guests";
import { gateAccess } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";

/**
 * Guest list / attendance export (v2.5, A13): a CSV the host can open
 * in Excel — name, party size, status, phone, group, meal, seats,
 * note, entry code, check-in time. Host-gated: the file carries entry
 * codes, so it never leaves without a valid host secret.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "expensiveRead", `export:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "export", { forbiddenMessage: "Exporting the guest list needs the management link — open the dashboard from your management link and try again." });
    if (!auth.ok) return auth.response;
    // Access slice 1: the CSV is usable without us, so it is
    // published + entitled only. A secret link authenticates the
    // host; it never proves the event was paid for.
    const accessGate = await gateAccess({ action: "export_event", accountId: auth.caller.accountId, eventId: id });
    if (accessGate) return accessGate;
    const csv = await buildGuestCsv(id);
    const safeName = event.name.replace(/[^A-Za-z0-9-_]+/g, "-").slice(0, 60) || "guests";
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}-guests.csv"`,
        // Entry codes + phones: never cached anywhere.
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
