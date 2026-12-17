import { NextRequest } from "next/server";
import { designAppendBodySchema } from "@/lib/shared/api-schemas/events";
import { getEvent } from "@/features/events";
import {
  appendEventDesignRevision,
  isDesignStoreUnavailable,
  listDesignRevisions,
} from "@/features/invitation-design";
import { authorizeEvent } from "@/lib/auth-middleware";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import type { DesignRevision } from "@/lib/invitation-design";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";

/**
 * InvitationDesign revisions (S3 persistence, docs/invitation-design.md).
 * GET — manage-gated history: metadata for every revision plus the
 * head revision in full (the Studio edits the head; older documents
 * stay server-side until a restore surface needs one, so a long
 * photo-bearing history never rides one response).
 * POST — append one revision: a human document, or a design
 * direction behind its hash-bound confirm. Account-based only:
 * the owning account or a team role that may manage
 * (authorizeDesignWrite in the store); a management-link, deputy
 * or demo caller has no account to author a revision and is
 * refused. Idempotency keys replay; reuse with different content
 * conflicts. Guests never read this route — the guest renderer
 * switch is a later slice, and no price/lock/internal copy exists
 * here to leak.
 */
function revisionMeta(r: DesignRevision) {
  return {
    revision: r.revision,
    parentHash: r.parentHash,
    hash: r.hash,
    source: r.source,
    actorAccountId: r.actorAccountId,
    idempotencyKey: r.idempotencyKey,
    createdAt: r.createdAt,
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `design:${id}`);
  if (limited) return limited;
  try {
    if (!(await getEvent(id))) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", { mutating: false });
    if (!auth.ok) return auth.response;
    const history = await listDesignRevisions(id);
    const head = history[history.length - 1] ?? null;
    return json({
      revisions: history.map(revisionMeta),
      head: head ? { ...revisionMeta(head), doc: head.doc } : null,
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

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `design:${id}`);
  if (limited) return limited;
  try {
    if (!(await getEvent(id))) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "manage", { mutating: true });
    if (!auth.ok) return auth.response;
    const body = await parseBody(req, designAppendBodySchema);
    if (!body.ok) return body.response;
    const result = await appendEventDesignRevision({
      eventId: id,
      // Account-based authoring: link/deputy/demo callers resolve
      // to no account and the store refuses them by construction.
      actorAccountId: auth.caller.accountId ?? "",
      ownerAccountId: await getEventOwnerAccountId(id),
      role: auth.caller.teamRole,
      idempotencyKey: body.data.idempotencyKey,
      // superRefine guarantees the per-kind fields are present.
      write: body.data.kind === "human"
        ? { kind: "human", doc: body.data.doc ?? {} }
        : {
            kind: "direction",
            patternId: body.data.patternId ?? "",
            confirmHash: body.data.confirmHash ?? "",
          },
    });
    if (!result.ok) {
      if (result.reason === "forbidden") {
        return errorResponse(
          "Saving an invitation design needs the owning account — sign in and try again.",
          403,
          "FORBIDDEN",
        );
      }
      if (result.reason === "idempotency-conflict") {
        return errorResponse(
          "That save was already recorded with different content — reload the design and try again.",
          409,
          "CONFLICT",
        );
      }
      if (result.reason === "storage-quota") {
        return errorResponse(
          "Your photos have reached their storage limit — remove a photo from an older event or hall, then try again.",
          413,
          "STORAGE_QUOTA_EXCEEDED",
        );
      }
      return errorResponse(`Invitation design refused: ${result.reason}`, 400);
    }
    return json(
      {
        revision: { ...revisionMeta(result.revision), doc: result.revision.doc },
        replayed: result.replayed,
      },
      result.replayed ? 200 : 201,
    );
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

export async function PUT() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}

export async function DELETE() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
