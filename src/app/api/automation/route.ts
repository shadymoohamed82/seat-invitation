import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  automationEnabled, automationErrorHttp, automationOverview,
  createAutomationRule, decideAutomationRun, setAutomationRuleEnabled,
  sweepMyAutomation, triageAutomationInbox,
} from "@/lib/automation/automation-service";
import { requireAccount } from "@/lib/auth-middleware";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * /api/automation — the signed-in organizer's automation surface
 * (S5; AGENT_AUTOMATION on by default, explicit off = 404 like a
 * route that does not exist). Tenant is the session account;
 * there is no account-id parameter, so another account's rules,
 * runs and inbox are unreachable here. GET first sweeps this
 * tenant's due work (bounded), then returns rules, recent runs,
 * inbox tasks/drafts and plain counts. POST actions create/toggle
 * preset rules, decide a waiting run by its exact binding hash,
 * triage an inbox item, or run the sweep now. Nothing here sends
 * anything to a guest, ever: drafts wait in the inbox for the
 * organizer to write and send themselves.
 */
const bodySchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create_rule"),
    name: z.string().trim().min(1).max(80),
    trigger: z.enum([
      "guest.rsvp_confirmed", "guest.rsvp_declined", "guest.checked_in",
      "seating.capacity_reached", "event.created", "event.published",
    ]),
    actionKind: z.enum(["organizer_task", "draft_message"]),
    askFirst: z.boolean(),
    channel: z.enum(["whatsapp", "email", "sms"]).optional(),
  }),
  z.strictObject({
    action: z.literal("set_rule_enabled"),
    ruleId: z.string().min(1).max(128),
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("decide_run"),
    runId: z.string().min(1).max(128),
    decision: z.enum(["approve", "reject"]),
    bindingHash: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.strictObject({
    action: z.literal("triage_inbox"),
    itemId: z.string().min(1).max(128),
    status: z.enum(["open", "done", "dismissed"]),
  }),
  z.strictObject({ action: z.literal("run_now") }),
]);

function fail(err: unknown) {
  const mapped = automationErrorHttp(err);
  if (mapped) return errorResponse(mapped.message, mapped.status, mapped.code);
  return handleError(err);
}

export async function GET(req: NextRequest) {
  if (!automationEnabled()) {
    return errorResponse("Not found.", 404, "NOT_FOUND");
  }
  const limited = await enforceRateLimit(req, "read", "automation");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    return json(await automationOverview(auth.account.id));
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  if (!automationEnabled()) {
    return errorResponse("Not found.", 404, "NOT_FOUND");
  }
  const limited = await enforceRateLimit(req, "auth", "automation-act");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const accountId = auth.account.id;
  try {
    switch (body.data.action) {
      case "create_rule":
        return json({ rule: await createAutomationRule(accountId, body.data) });
      case "set_rule_enabled":
        return json({
          rule: await setAutomationRuleEnabled(
            accountId, body.data.ruleId, body.data.enabled),
        });
      case "decide_run": {
        const run = await decideAutomationRun(
          accountId, body.data.runId,
          body.data.decision === "approve", body.data.bindingHash);
        return json({ run: { id: run.id, status: run.status } });
      }
      case "triage_inbox":
        return json({
          item: await triageAutomationInbox(
            accountId, body.data.itemId, body.data.status),
        });
      case "run_now":
        return json({ sweep: await sweepMyAutomation(accountId) });
    }
  } catch (err) {
    return fail(err);
  }
}
