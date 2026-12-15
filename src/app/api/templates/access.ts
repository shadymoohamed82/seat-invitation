/**
 * Template access — who may see one template (shared by the
 * /api/templates/[id] routes).
 *
 * Templates are PRIVATE. A template is visible to exactly two
 * callers, and to nobody else (a stranger guessing an id gets the
 * same 404 as a missing id — existence itself is private):
 * - the account that owns it (owner_account_id), via its session
 *   cookie (+ CSRF on mutations);
 * - a host who proves host access to the template's source event
 *   (the secret-link host's library has no account to key on), by
 *   passing that event's id as `eventId` (query for GET/DELETE, body
 *   for PATCH) and passing authorizeEvent on it.
 *
 * Step 5 (integration round, D3) adds one exception: the four
 * starter templates (`builtin-*` ids) are PUBLIC and READ-ONLY —
 * anyone may GET one, and every mutation refuses with 404.
 *
 * A caller with neither gets 404, never 403 — so the answer never
 * confirms the template exists.
 */
import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api";
import { authorizeEvent, requireAccount, resolveAccountSession } from "@/lib/auth-middleware";
import {
  getBuiltinTemplate,
  getTemplate,
  isBuiltinTemplateId,
  type EventTemplate,
} from "@/features/templates";

export interface TemplateAccess {
  /** The signed-in account, when the caller has one. */
  accountId: string | null;
  /** The source event the caller proved host access to, when one was given. */
  eventId: string | null;
}

export async function loadVisibleTemplate(
  req: NextRequest,
  id: string,
  opts?: { mutating?: boolean; eventId?: string | null },
): Promise<
  | { ok: true; template: EventTemplate; access: TemplateAccess }
  | { ok: false; response: Response }
> {
  const notFound = errorResponse("Template not found", 404, "NOT_FOUND");
  // Step 5 (integration round, D3): a starter template is PUBLIC
  // and READ-ONLY — anyone may read it (the anonymous gallery and
  // the ?template= pre-select both fetch it without an account),
  // and nobody may mutate it: rename / delete refuse with the same
  // 404 as a missing id, so the read-only promise holds at the API
  // layer, not just in the UI. Applying a starter goes through the
  // picker's client fill, never this gate.
  if (isBuiltinTemplateId(id)) {
    if (opts?.mutating) return { ok: false, response: notFound };
    const builtin = getBuiltinTemplate(id);
    if (!builtin) return { ok: false, response: notFound };
    const session = await resolveAccountSession(req);
    return {
      ok: true,
      template: builtin,
      access: { accountId: session?.account.id ?? null, eventId: null },
    };
  }
  const template = await getTemplate(id);
  if (!template) return { ok: false, response: notFound };
  const session = await resolveAccountSession(req);
  const accountId = session?.account.id ?? null;
  if (accountId && template.ownerAccountId === accountId) {
    if (opts?.mutating) {
      const auth = await requireAccount(req, { mutating: true });
      if (!auth.ok) return { ok: false, response: auth.response };
    }
    return { ok: true, template, access: { accountId, eventId: null } };
  }
  const eventId = opts?.eventId ?? null;
  if (eventId && template.sourceEventId === eventId) {
    // RoundPerm: reading a snapshot is manage-level; renaming or
    // DELETING the organizer's template through event access is
    // settings-level (member manage must not destroy the library).
    const auth = await authorizeEvent(req, eventId, opts?.mutating ? "settings" : "manage", { mutating: opts?.mutating });
    if (!auth.ok) return { ok: false, response: notFound };
    return { ok: true, template, access: { accountId, eventId } };
  }
  return { ok: false, response: notFound };
}
