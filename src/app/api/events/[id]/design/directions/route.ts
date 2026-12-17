import { NextRequest } from "next/server";
import { designDirectionsBodySchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import {
  isDesignStoreUnavailable,
  listDesignRevisions,
} from "@/features/invitation-design";
import { authorizeEvent } from "@/lib/auth-middleware";
import { proposeDesigns } from "@/lib/agent-design";
import { designDirectionConfirmHash } from "@/lib/invitation-design";
import { parseDesignTaste } from "@/lib/shared/design-taste";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";

/**
 * Three design directions (S3 step 3, docs/invitation-design.md).
 * POST { taste } — the host's own words for the night, read once
 * by the deterministic parser (design-taste.ts, zero model cost)
 * and never stored. Answers exactly three distinct directions
 * (choice diet), each with the confirm hash bound to the exact
 * head revision the host is looking at; applying one is the
 * existing design POST behind that hash, never automatic, never
 * a publish/send/delete. Proposing writes nothing.
 *
 * A head revision must exist first (409 NO_DESIGN_HEAD): a
 * direction is a new version of a saved design, so the panel's
 * first step saves the current invitation as version 1. Guests
 * never read this route.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `design-directions:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, designDirectionsBodySchema);
    if (!body.ok) return body.response;
    const history = await listDesignRevisions(id);
    const head = history[history.length - 1];
    if (!head) {
      return errorResponse(
        "Save your current invitation as the first design version, then ask for other directions.",
        409,
        "NO_DESIGN_HEAD",
      );
    }
    const taste = parseDesignTaste(body.data.taste, head.doc.occasion);
    const proposals = proposeDesigns({
      ...taste,
      currentDesignId: head.doc.patternId ?? head.doc.film.designId,
    });
    return json({
      headRevision: head.revision,
      directions: proposals.map((proposal) => ({
        proposal,
        confirmHash: designDirectionConfirmHash(head, proposal),
      })),
    });
  } catch (err) {
    if (isDesignStoreUnavailable(err)) {
      return errorResponse(
        "Invitation designs are not available yet — please try again later.",
        503,
      );
    }
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
