import { NextRequest } from "next/server";
import { getGuestByToken } from "@/lib/guests";
import { getDb } from "@/lib/db";
import { checkRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";

/** A guest who declined can change their mind — status back to INVITED. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await checkRateLimit(req, "booking", `rejoin:${token}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    if (guest.status !== "DECLINED") {
      return json({ guest });
    }
    await (await getDb()).prepare(`UPDATE guests SET status = 'INVITED' WHERE id = ?`)
      .run(guest.id);
    return json({ guest: { ...guest, status: "INVITED" as const } });
  } catch (err) {
    return handleError(err);
  }
}
