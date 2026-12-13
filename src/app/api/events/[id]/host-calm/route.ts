import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { getEvent } from "@/features/events";
import {
  freezeCatering, getHostCalmState, recordPrintRun, unfreezeCatering,
} from "@/features/host-calm";
import { authorizeEvent } from "@/lib/auth-middleware";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * Host calm (Wave 4 Slice 3) — host-only (manage gate).
 * GET: freeze + last print-run state. POST actions: freeze /
 * unfreeze catering numbers, record a print-pack run. Snapshots
 * are computed server-side from the DB; the client sends only the
 * action. Nothing here sends anything to anyone, ever.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `host-calm:${id}`);
  if (limited) return limited;
  try {
    if (!(await getEvent(id))) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", { mutating: false });
    if (!auth.ok) return auth.response;
    return json(await getHostCalmState(id));
  } catch (err) {
    return handleError(err);
  }
}

const bodySchema = z.object({
  action: z.enum(["freeze", "unfreeze", "print"]),
  hasSeating: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `host-calm:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", {
      mutating: true,
      forbiddenMessage:
        "This change needs the host link — open the dashboard from your host link and try again.",
    });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, bodySchema);
    if (!body.ok) return body.response;
    if (body.data.action === "freeze") {
      const freeze = await freezeCatering(id, body.data.hasSeating ?? event.venueId !== null);
      return json({ freeze });
    }
    if (body.data.action === "unfreeze") {
      await unfreezeCatering(id);
      return json({ freeze: null });
    }
    return json({ lastPrint: await recordPrintRun(id) });
  } catch (err) {
    return handleError(err);
  }
}
