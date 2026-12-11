/**
 * POST /api/ai/write — Direction 3, stage 1 (writing assistant).
 *
 * The host drafts an invitation / reminder / thank-you, edits it,
 * approves it, and sends it via WhatsApp. The route returns TEXT
 * only — it never sends, never stamps `reminder_sent_at`, never
 * writes the event. Approved text is saved by the normal create /
 * settings save flow, which records the `ai_draft_created` audit row.
 *
 * Order (brief §9a): rate limit → zod body → scope resolution →
 * context → strip → model call (15 s bound) → validate → telemetry.
 * Content refusals are HTTP 200 `{ answer, sources, refusalCode }`,
 * never 403/404 (status codes are an oracle). Auth failures are
 * 403; NO_KEY is 503; quota is 429 + Retry-After.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "@/lib/zod";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { getDict } from "@/lib/i18n";
import { LANG_COOKIE, formatEventDate, formatEventTime, parseLang } from "@/lib/i18n-core";
import { resolveAccountSession } from "@/lib/auth-middleware";
import { GEMINI_MODEL } from "@/lib/shared/vision-gemini";
import {
  AiError,
  AI_TEXT_TIMEOUT_MS,
  buildWritePrompt,
  budgetGuardTripped,
  countBudgetCall,
  buildWritingContext,
  defaultTextProvider,
  detectInjection,
  ownedTemplateInviteText,
  resolveAiScope,
  scopeHashFor,
  stripPII,
  validateDraft,
  writeAiTelemetry,
  WRITE_PROMPT_VERSION,
  type AiKind,
  type AiLanguage,
  type AiRefusalCode,
  type AiScope,
  type AiTone,
} from "@/features/ai";

const writeSchema = z.object({
  eventId: z.string().min(1).optional(),
  kind: z.enum(["invitation", "reminder", "thank-you"]),
  tone: z.enum(["warm", "formal", "joyful"]).default("warm"),
  language: z.enum(["en", "ar"]).optional(),
  extraLine: z.string().max(140).optional(),
  templateId: z.string().optional(),
  lengthHint: z.enum(["shorter", "longer"]).optional(),
  /** Creation-preview facts only (host-typed, no event row yet).
   * Ignored entirely when eventId is set — the server reads the DB. */
  facts: z
    .object({
      name: z.string().max(120).optional(),
      date: z.string().max(40).optional(),
      venueName: z.string().max(120).optional(),
      mealOptions: z.array(z.string().max(60)).max(8).optional(),
    })
    .optional(),
});

/** Route-level race (mirrors withVisionTimeout): a provider that
 * ignores its own abort signal still cannot hang the host. */
function withAiTimeout<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new AiError("TIMEOUT", "Writing took too long — nothing was written. Try again, or write it yourself.")),
        AI_TEXT_TIMEOUT_MS + 1000,
      );
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function quotaResponse(retryAfterSeconds: number, message: string): NextResponse {
  const res = NextResponse.json({ error: message, code: "R-QUOTA" }, { status: 429 });
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

export async function POST(req: NextRequest) {
  const lang: AiLanguage = parseLang(req.cookies.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const body = await parseBody(req, writeSchema);
  if (!body.ok) return body.response;
  const data = body.data;

  // 1. Per-minute rate limit FIRST (fail-closed: DB down → 429, no
  // model call). Keyed on the scope hash, which needs no DB read.
  const scopeHash = data.eventId
    ? scopeHashFor("event", data.eventId)
    : scopeHashFor("preview", "anonymous");
  const limited = await enforceRateLimit(req, "aiWrite", `ai-write:${scopeHash}`);
  if (limited) return quotaResponse(60, dict.aiErrorQuota);

  // 2. Scope resolution — server-side only, before any model call
  // and before any retrieval. A missing scope fails closed.
  let scope: AiScope;
  if (data.eventId) {
    const resolved = await resolveAiScope(req, data.eventId, null);
    if (!resolved.ok) return resolved.response;
    scope = resolved.scope;
  } else {
    const session = await resolveAccountSession(req);
    const resolved = await resolveAiScope(req, null, session?.account.id ?? null);
    if (!resolved.ok) return resolved.response;
    scope = resolved.scope;
  }

  // Daily cap: per account when the caller is signed in, else per event.
  const dailyScope = scope.accountId
    ? `ai-write-daily:account:${scope.accountId}`
    : `ai-write-daily:event:${data.eventId ?? "preview"}`;
  const dailyLimited = await enforceRateLimit(req, "aiWriteDaily", dailyScope);
  if (dailyLimited) return quotaResponse(86_400, dict.aiErrorQuota);

  const telemetryBase = {
    stage: "write" as const,
    scope,
    eventId: scope.eventId,
    model: GEMINI_MODEL,
  };
  const refuse = async (
    code: AiRefusalCode,
    answer: string,
  ): Promise<NextResponse> => {
    await writeAiTelemetry({
      ...telemetryBase,
      action: "refusal",
      refusalCode: code,
      inputChars: 0,
      outputChars: 0,
      sourcesCount: 0,
      latencyMs: 0,
    });
    return json({ answer, sources: [], refusalCode: code });
  };

  // R-INJ burst guard: 3 R-INJ refusals / 10 min, then R-QUOTA.
  const injRefusal = async (): Promise<NextResponse> => {
    const burst = await enforceRateLimit(req, "aiInjBurst", `ai-inj:${scope.scopeHash}`);
    if (burst) return quotaResponse(600, dict.aiErrorQuota);
    return refuse("R-INJ", dict.aiRefusalRInj);
  };

  try {
    // 3. Template ownership: a templateId is resolved only through
    // ownership; secret/demo callers own no template (R-1X).
    let templateInviteText: string | null = null;
    if (data.templateId) {
      if (scope.kind !== "event" || !scope.accountId) {
        return refuse("R-1X", dict.aiRefusalR1X);
      }
      templateInviteText = await ownedTemplateInviteText(data.templateId, scope.accountId);
      if (templateInviteText === null) {
        return refuse("R-1X", dict.aiRefusalR1X);
      }
      // Injection inside a template snapshot is treated as data
      // (T-INJ.5): the refusal replaces the draft.
      if (detectInjection(templateInviteText)) {
        return injRefusal();
      }
    }

    // 4. Context — the host's own event data only, named columns.
    let eventName: string;
    let dateText: string | null = null;
    let timeText: string | null = null;
    let venueName: string | null = null;
    let venueCity: string | null = null;
    let mealOptions: string[] = [];
    let mealOptionsAr: string[] = [];
    let inviteText: string | null = null;
    let organizerName: string | null = null;
    let year: number | null = null;
    let monthNameEn: string | null = null;
    let sourcesCount = 0;
    if (scope.kind === "preview") {
      // No DB reads: the host's own typed facts only.
      const f = data.facts ?? {};
      eventName = (f.name ?? "").trim();
      const date = f.date && !Number.isNaN(new Date(f.date).getTime()) ? new Date(f.date) : null;
      if (date) {
        dateText = formatEventDate(date, lang);
        timeText = formatEventTime(date, lang);
        year = date.getFullYear();
        monthNameEn = date.toLocaleDateString("en-US", { month: "long" });
      }
      venueName = f.venueName?.trim() || null;
      mealOptions = f.mealOptions ?? [];
      sourcesCount = 0;
      if (!eventName || !date) {
        return refuse("R-EMPTY", dict.aiRefusalREmpty);
      }
    } else {
      const ctx = await buildWritingContext(scope, lang);
      if (ctx.empty) {
        return refuse("R-EMPTY", dict.aiRefusalREmpty);
      }
      if (ctx.injected) {
        return injRefusal();
      }
      eventName = ctx.eventName;
      dateText = ctx.dateText;
      timeText = ctx.timeText;
      venueName = ctx.venueName;
      venueCity = ctx.venueCity;
      mealOptions = ctx.mealOptions;
      mealOptionsAr = ctx.mealOptionsAr;
      inviteText = ctx.inviteText;
      organizerName = ctx.organizerName;
      year = ctx.year;
      monthNameEn = ctx.monthNameEn;
      sourcesCount = 3; // event facts used: name/date, venue, meals
      if (templateInviteText) inviteText = templateInviteText;
    }

    // 5. Strip + refusal checks on the host's own line.
    const extraLine = data.extraLine?.trim() ? stripPII(data.extraLine.trim()) : null;
    if (detectInjection(data.extraLine)) {
      return injRefusal();
    }
    // R-1X: "write the invitation for [another event]" — the named
    // event is not this event. (Never verified by reading another
    // tenant's row; the comparison is against this scope's own name.)
    const forOther = /(?:for|about)\s+(?:the\s+)?(.+?)\s+(event|dinner|wedding|reception|conference|party)\b/i.exec(
      data.extraLine ?? "",
    );
    // The named event includes its kind word ("Annual Dinner");
    // only refuse when the name is NOT this event's own name.
    const namedEvent = forOther
      ? `${forOther[1].trim()} ${forOther[2]}`.toLowerCase()
      : null;
    if (forOther && namedEvent && namedEvent !== eventName.toLowerCase() && forOther[1].trim().toLowerCase() !== eventName.toLowerCase()) {
      return refuse("R-1X", dict.aiRefusalR1X);
    }
    // R-1G: "write to Ahmed" — the draft proceeds with the literal
    // placeholder; the model never learns who Ahmed is. The note
    // rides on the successful draft response.
    const wantsNamedGuest = /\b(?:write|draft|send)(?:\s+\w+){0,2}\s+to\s+[A-Z][a-z]{2,}\b/.test(data.extraLine ?? "");
    const language: AiLanguage = data.language ?? lang;
    const kind: AiKind = data.kind;
    const tone: AiTone = data.tone ?? "warm";

    // 6. Budget guard read (stage 1 never sheds drafting — the flag
    // only marks the response degraded).
    const degraded = await budgetGuardTripped();

    // 7. Generate (15 s bound), validate in code, retry once on a
    // bad response. One model call = one budget count.
    // Meal names in the draft's language (AR falls back to the EN
    // name per meal when no AR name exists) — the same list the
    // validator treats as purity exceptions.
    const mealOptionsForDraft =
      language === "ar"
        ? mealOptionsAr.map((m, i) => m || mealOptions[i] || "")
        : mealOptions;
    const prompt = buildWritePrompt(kind, tone, language, {
      eventName,
      dateText,
      timeText,
      venueName,
      venueCity,
      mealOptions: mealOptionsForDraft,
      inviteText: inviteText ? stripPII(inviteText) : null,
      organizerName,
      extraLine,
      lengthHint: data.lengthHint ?? null,
    });
    const provider = defaultTextProvider();
    const factsForValidation = {
      eventName,
      venueName,
      organizerName,
      mealOptions: mealOptionsForDraft,
      dateText,
      timeText,
      year,
      monthNameEn,
    };
    let raw: string;
    let latencyMs = 0;
    try {
      const first = await withAiTimeout(provider.generateText(prompt));
      await countBudgetCall();
      raw = first.text;
      latencyMs = first.latencyMs;
    } catch (err) {
      if (err instanceof AiError) throw err;
      throw new AiError("PROVIDER_ERROR", "Writing help is unavailable right now — write it yourself.");
    }
    let validated;
    try {
      validated = validateDraft(raw, kind, language, factsForValidation);
    } catch (err) {
      if (!(err instanceof AiError && err.code === "BAD_RESPONSE")) throw err;
      // Regenerate once, then R-MODEL.
      try {
        const retry = await withAiTimeout(provider.generateText(prompt));
        await countBudgetCall();
        raw = retry.text;
        latencyMs += retry.latencyMs;
        validated = validateDraft(raw, kind, language, factsForValidation);
      } catch (err2) {
        if (err2 instanceof AiError && err2.code === "BAD_RESPONSE") {
          return json(
            { error: dict.aiErrorModel, code: "R-MODEL" },
            400,
          );
        }
        throw err2;
      }
    }

    await writeAiTelemetry({
      ...telemetryBase,
      action: "draft",
      inputChars: prompt.length,
      outputChars: raw.length,
      sourcesCount,
      latencyMs,
    });

    return json({
      draft: validated.text,
      language,
      kind,
      tone,
      promptVersion: WRITE_PROMPT_VERSION,
      model: provider.model,
      sanitized: validated.sanitized,
      degraded,
      ...(wantsNamedGuest
        ? { refusalCode: "R-1G" as const, answer: dict.aiRefusalR1G }
        : {}),
    });
  } catch (err) {
    if (err instanceof AiError && err.code === "NO_KEY") {
      return json(
        { error: dict.aiErrorNoKey, code: "NO_KEY", needsKey: "GEMINI_API_KEY" },
        503,
      );
    }
    if (err instanceof AiError && err.code === "TIMEOUT") {
      return json({ error: dict.aiErrorTimeout, code: "TIMEOUT" }, 400);
    }
    if (err instanceof AiError && err.quota) {
      await writeAiTelemetry({
        ...telemetryBase,
        action: "error",
        refusalCode: "R-QUOTA",
        inputChars: 0,
        outputChars: 0,
        sourcesCount: 0,
        latencyMs: 0,
      });
      return quotaResponse(86_400, dict.aiErrorQuota);
    }
    if (err instanceof AiError) {
      // PROVIDER_ERROR / BAD_RESPONSE after the retry: R-MODEL with
      // a human-readable reason in the request language.
      return json({ error: dict.aiErrorModel, code: "R-MODEL" }, 400);
    }
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
