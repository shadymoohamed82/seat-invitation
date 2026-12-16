import { NextRequest } from "next/server";
import { templateCreateBodySchema as createSchema } from "@/lib/shared/api-schemas/templates";
import {
  enforceRateLimit,
  errorResponse,
  handleError,
  json,
  parseBody,
} from "@/lib/api";
import { authorizeEvent, resolveAccountSession } from "@/lib/auth-middleware";
import {
  attachSourceEventNames,
  createTemplateFromEvent,
  listBuiltinTemplates,
  listTemplates,
  TEMPLATE_DEMO_MESSAGE,
  templateSummary,
} from "@/features/templates";
import { DEMO_EVENT_ID } from "@/features/events";

/**
 * Template library (Variant 2) — collection.
 *
 * GET /api/templates — the caller's private templates: the signed-in
 * account's own, plus (with ?eventId= + host access to that event)
 * the templates saved from that event. Anonymous with no eventId
 * gets 401; the list never contains another host's templates.
 * With ?builtins=1 the response also carries `builtins` — the four
 * public starter templates (Step 5, D3) — and an anonymous caller
 * gets them with an empty private list instead of a 401.
 * POST /api/templates — save an event as a template (host-only, same
 * gate as Duplicate). Body: { eventId, name }.
 */

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "templates:list");
  if (limited) return limited;
  try {
    const session = await resolveAccountSession(req);
    const accountId = session?.account.id ?? null;
    const eventId = req.nextUrl.searchParams.get("eventId");
    // Step 5 (integration round, D3): `?builtins=1` asks for the
    // public starter templates alongside the caller's private list.
    // The picker — the only caller that passes it — renders the
    // starters above the owned rows, for signed-in hosts and
    // anonymous visitors alike. Every other caller keeps today's
    // shape exactly (no `builtins` key in the response).
    const builtinsRequested = req.nextUrl.searchParams.get("builtins") === "1";
    const builtins = () => listBuiltinTemplates().map(templateSummary);
    if (!accountId && !eventId) {
      if (builtinsRequested) return json({ templates: [], builtins: builtins() });
      return errorResponse("Sign in to continue.", 401, "UNAUTHORIZED");
    }
    // The event scope is passed through ONLY when host access to
    // that event was just proven — an account caller who fails the
    // event check still lists their own templates, never the event's.
    let visibleEventId: string | null = null;
    if (eventId) {
      const auth = await authorizeEvent(req, eventId, "manage");
      if (auth.ok) {
        visibleEventId = eventId;
      } else if (!accountId) {
        // The public starters are still public: only the private
        // event slice is empty. (The picker never passes eventId on
        // the list fetch, so no real caller hits this branch.)
        if (builtinsRequested) return json({ templates: [], builtins: builtins() });
        return auth.response;
      }
    }
    const templates = await listTemplates(accountId, visibleEventId);
    // Step 6 (E P6/P7): every list row shows its created date and
    // its source-event name — the summaries are enriched here, so
    // the picker, the dashboard list and /home all read the same
    // shape from the one list endpoint.
    const enriched = await attachSourceEventNames(templates.map(templateSummary));
    return json({
      templates: enriched,
      ...(builtinsRequested ? { builtins: builtins() } : {}),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "import", "templates:create");
  if (limited) return limited;
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;
  // RoundPerm: saving into the organizer's library is settings-
  // level curation (host/deputy/team owner+admin), not member
  // manage — a member must not snapshot the house setup home.
  const auth = await authorizeEvent(req, body.data.eventId, "settings", {
    mutating: true,
    forbiddenMessage:
      "Saving a template needs the management link — open the dashboard from your management link and try again.",
  });
  if (!auth.ok) return auth.response;
  try {
    // Attribution follows the EVENT, not an ambient session: only
    // the owning account caller saves into their own library; a
    // deputy/admin/secret host saves into the event owner's.
    const ownerAccountId = auth.caller.via === "account" ? auth.caller.accountId : null;
    // Step 2 (feature boundaries, 2e): the demo refusal lives here, at
    // the route — the demo is public and can never be the source of a
    // private template. It used to live in createTemplateFromEvent; a
    // demo concern does not belong in the snapshot builder, and this
    // route is the only production caller of it.
    // Wave 1 slice 3: this is a refusal, not a server failure — answer
    // 400 with the existing { error, code } shape instead of throwing
    // a plain Error that handleError (fail-closed) mapped to 500
    // INTERNAL_ERROR with generic text. The dashboard translates the
    // message into its inline notice (templatesDemoRefusal).
    if (body.data.eventId === DEMO_EVENT_ID) {
      return errorResponse(TEMPLATE_DEMO_MESSAGE, 400, "VALIDATION_FAILED");
    }
    const template = await createTemplateFromEvent(
      body.data.eventId,
      body.data.name,
      ownerAccountId,
    );
    const [enriched] = await attachSourceEventNames([templateSummary(template)]);
    return json({ template: enriched }, 201);
  } catch (err) {
    return handleError(err);
  }
}
