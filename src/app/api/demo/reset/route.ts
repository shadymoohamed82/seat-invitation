/**
 * POST / GET /api/demo/reset — restore the hosted demo event to pristine.
 *
 * Both verbs share one handler on purpose: Vercel Cron invokes its
 * target with a GET, while the manual "Reset demo" button on the demo
 * dashboard POSTs. Either way the caller must prove it may reset:
 * - `Authorization: Bearer <CRON_SECRET>` — what Vercel Cron sends
 *   automatically (CRON_SECRET is set on the Vercel project; the cron
 *   invocation carries the project's value as the Bearer token), OR
 * - `{ "hostSecret": "<the demo event's host secret>" }` in the JSON
 *   body — what the dashboard button sends from sessionStorage.
 * Anything else is 401. When CRON_SECRET is unset, the Bearer check
 * is skipped outright — an empty secret never matches.
 *
 * A fresh database has no demo event yet: the handler seeds it first,
 * so the daily cron also heals a wiped database. When the demo event
 * is missing AND the database is not empty, there is nothing safe to
 * reset — 404.
 */
import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent, type DemoSeeder } from "@/features/events";
import { seedDemoSamples } from "@/features/demo-samples";
import { pruneAiRequests } from "@/features/ai";
import { runAutomationWorkerOnce } from "@/lib/automation/agent-events-worker";
import { verifyHostSecret } from "@/lib/host-auth";
import { recordAudit } from "@/lib/audit";

/**
 * Constant-time Bearer check for CRON_SECRET (S-12 / P2-6): the old
 * code compared with `auth === \`Bearer ${cronSecret}\``. The
 * codebase's own rule ("never compare secrets with `===`") already
 * holds everywhere else (host secrets use timingSafeEqual in
 * `doorPinMatches` / `verifyHostSecret`); this route was the one
 * exception. timingSafeEqual needs equal-length buffers — a
 * different-length header is a mismatch outright (comparing
 * unequal-length buffers would throw). The empty-secret guard stays:
 * an unset CRON_SECRET never matches, not even against `Bearer `.
 */
function cronBearerMatches(
  auth: string | null,
  cronSecret: string | undefined,
): boolean {
  if (!cronSecret || !auth) return false;
  const expected = Buffer.from(`Bearer ${cronSecret}`, "utf8");
  const actual = Buffer.from(auth, "utf8");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

async function handleReset(req: NextRequest) {
  // The cron proves itself FIRST: a call authenticated with
  // CRON_SECRET is the daily reset itself, so it is never rate
  // limited — the cron must not 429 itself. Anything else (the
  // dashboard button, unauthenticated traffic) is limited as before.
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const cronOk = cronBearerMatches(auth, cronSecret);

  if (!cronOk) {
    const limited = await enforceRateLimit(req, "import", "demo-reset");
    if (limited) return limited;
  }

  let hostOk = false;
  if (!cronOk) {
    let body: unknown = null;
    try {
      body = await req.json();
    } catch {
      // GET has no body; a POST without one is just unauthenticated.
    }
    const hostSecret = (body as { hostSecret?: unknown } | null)?.hostSecret;
    if (typeof hostSecret === "string" && hostSecret) {
      hostOk = await verifyHostSecret(DEMO_EVENT_ID, hostSecret);
    }
  }

  if (!cronOk && !hostOk) {
    return errorResponse("Not authorized", 401);
  }

  try {
    // Living Demo: the seeder rides in as a callback (feature
    // boundaries — the events feature may not import the
    // demo-samples feature, R3). The
    // fresh-create seed and the wipe + reseed both carry the 12
    // sample guests; the manual "Reset demo" button shares this
    // handler, so it reseeds too.
    const seed: DemoSeeder = (tx) => seedDemoSamples(tx, DEMO_EVENT_ID);
    await ensureDemoSeeded(seed);
    const ok = await resetDemoEvent(seed);
    if (!ok) return errorResponse("Demo event not found", 404);
    // D-SH13: the 90-day ai_requests prune rides this daily cron
    // (no second cron entry — the demo reset already runs daily
    // with the right auth). Best-effort: a prune failure must never
    // fail the reset.
    try {
      await pruneAiRequests();
    } catch {
      // Pruning is housekeeping, not the reset.
    }
    // S5: the automation sweep backstop rides this daily cron
    // (no second cron entry, credential handling untouched).
    // Organizers who open /automation sweep their own tenant
    // promptly; this bounded all-tenant sweep covers everyone
    // else. Best-effort like the prune: a sweep failure must
    // never fail the reset, and queued work simply waits for
    // the next sweep — claims/leases make replay safe.
    try {
      await runAutomationWorkerOnce({});
    } catch {
      // Sweeping is housekeeping, not the reset.
    }
    // v2.7: demo resets are audited (actor "system" for the cron,
    // "host" for the dashboard button — the distinction is which
    // credential proved it).
    await recordAudit(DEMO_EVENT_ID, "demo_reset", cronOk ? "system" : "host");
    return json({ ok: true, reset: true, eventId: DEMO_EVENT_ID });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET(req: NextRequest) {
  return handleReset(req);
}

export async function POST(req: NextRequest) {
  return handleReset(req);
}
