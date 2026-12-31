/**
 * POST /api/invite/[token]/ask — Guest Q&A (AI Stage 2, Wave 4
 * Slice 5). "Ask about your invitation": answers from the guest's
 * OWN record only.
 *
 * Order: token → guest lookup → access gate → per-minute limit
 * (20/min per guest token, D-AI9) → classify deterministically.
 * Chips and classified questions answer from the record at zero
 * model calls and never burn the daily model cap. Refusals
 * (R-2X other guests, R-2H host-private, R-2W write requests,
 * R-INJ injection) are HTTP 200 answers, never an oracle, and
 * never reach the model. Only an unmatched free-text question
 * may spend one model call — after the daily cap (20/day/token)
 * and the 90% budget guard, which sheds guest questions first
 * (D-AI2) while chips keep working. An unapproved general-link
 * guest gets approval-status only, whatever they ask.
 *
 * Minimisation: the prompt facts are named fields of the guest's
 * own row + event + venue + host-approved practical rows. Phone,
 * entry code, token, other guests, host data: not fields, cannot
 * leak. Telemetry is metadata only (stage guest-qa, 90-day prune
 * rides the existing ai_requests job). Q&A never writes and
 * never messages the host — the unknown answer offers a draft
 * the guest copies and sends themselves.
 */
import { NextRequest } from "next/server";
import { guestAskBodySchema as askSchema } from "@/lib/shared/api-schemas/invite";
import {
  errorResponse, handleError, json, parseBody, rateLimitResponse,
  validateTokenParam,
} from "@/lib/api";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { getGuestByToken } from "@/features/guests";
import { getEvent } from "@/features/events";
import { getWeddingFilm } from "@/features/wedding-film";
import { resolveGuestInvitation } from "@/features/invitation-design";
import { getVenue, listTablesWithSeats } from "@/features/seating";
import { getDict } from "@/lib/i18n";
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import { isRateLimited } from "@/lib/rate-limit";
import { GEMINI_MODEL } from "@/lib/shared/vision-gemini";
import {
  buildGuestAnswer, buildGuestQaPrompt, classifyGuestQuestion,
  GUEST_QA_PROMPT_VERSION, isUnsureAnswer,
  type GuestChip, type GuestFacts, type GuestRefusalCode,
} from "@/lib/shared/guest-qa";
import {
  budgetGuardTripped, containsInventedContact, countBudgetCall,
  detectInjection, guestQaProvider, scopeHashFor, shouldShed,
  stripPII, writeAiTelemetry, type AiScope,
} from "@/features/ai";

const REFUSAL_KEY: Record<GuestRefusalCode, string> = {
  "R-2X": "askRefusalOther",
  "R-2H": "askRefusalHost",
  "R-2W": "askRefusalWrite",
  "R-INJ": "askRefusalInjection",
};

async function loadFacts(
  guest: Awaited<ReturnType<typeof getGuestByToken>>,
  language: "en" | "ar",
): Promise<GuestFacts | null> {
  if (!guest) return null;
  const event = await getEvent(guest.eventId);
  if (!event) return null;
  const venue = event.venueId ? await getVenue(event.venueId) : undefined;
  const tables = event.venueId ? await listTablesWithSeats(event.id) : [];
  const seatLabels: string[] = [];
  for (const t of tables) {
    for (const s of t.seats) {
      if (s.bookedByGuestId === guest.id) seatLabels.push(`${t.label} · ${s.label}`);
    }
  }
  const mealIdx = guest.meal ? event.mealOptions.indexOf(guest.meal) : -1;
  const mealLabel = guest.meal
    ? (language === "ar" && mealIdx >= 0 && event.mealOptionsAr[mealIdx]
        ? event.mealOptionsAr[mealIdx] : guest.meal)
    : null;
  const mealOptions = language === "ar"
    ? event.mealOptions.map((m, i) => event.mealOptionsAr[i] || m)
    : event.mealOptions;
  // S3 step 4: practical rows read the same effective film the
  // guest's invitation shows; the enabled law is unchanged.
  const { film } = await resolveGuestInvitation(
    event.id, await getWeddingFilm(event.id),
  );
  const night = film?.enabled ? film : null;
  const pick = (en: string, ar: string) => (language === "ar" ? ar || en : en);
  const date = new Date(event.date);
  const validDate = !Number.isNaN(date.getTime());
  return {
    guestName: guest.name,
    status: guest.status,
    partySize: guest.partySize,
    eventName: event.name,
    dateText: validDate ? formatEventDate(date, language) : null,
    timeText: validDate ? formatEventTime(date, language) : null,
    venueName: venue?.name ?? null,
    venueCity: venue?.city ?? null,
    seatLabels,
    mealLabel,
    mealOptions,
    doorMode: event.doorMode,
    approvalExpectation: event.approvalExpectation,
    doorsTime: night?.doorsTime ?? "",
    locationNote: night ? pick(night.locationNoteEn, night.locationNoteAr) : "",
    mapsUrl: night?.mapsUrl ?? "",
    dress: night ? pick(night.dressEn, night.dressAr) : "",
    parking: night ? pick(night.parkingEn, night.parkingAr) : "",
    children: night ? pick(night.childrenEn, night.childrenAr) : "",
  };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({
      action: "guest_or_door", accountId: null, eventId: guest.eventId,
    });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;

    const parsed = await parseBody(req, askSchema);
    if (!parsed.ok) return parsed.response;
    const { chip, question, language } = parsed.data;
    const dict = getDict(language) as unknown as Record<string, string>;

    const scope: AiScope = {
      kind: "guest", eventId: guest.eventId, accountId: null,
      via: "guest", scopeHash: scopeHashFor("guest", guest.id),
    };
    const telemetry = (
      action: "answer" | "refusal" | "error",
      extra: { refusalCode?: GuestRefusalCode | "R-QUOTA" | "R-MODEL"; model?: string;
        inputChars?: number; outputChars?: number; latencyMs?: number } = {},
    ) => writeAiTelemetry({
      stage: "guest-qa", scope, eventId: guest.eventId, action,
      refusalCode: extra.refusalCode ?? null,
      model: extra.model ?? "deterministic",
      promptVersion: GUEST_QA_PROMPT_VERSION,
      inputChars: extra.inputChars ?? (question?.length ?? 0),
      outputChars: extra.outputChars ?? 0,
      sourcesCount: 1, latencyMs: extra.latencyMs ?? 0,
    });

    // 20/min per guest token — every ask, chips included (abuse cap).
    const minute = await isRateLimited(`aiGuestQa:${scope.scopeHash}`, "aiGuestQa");
    if (minute.limited) return rateLimitResponse(minute.retryAfterSeconds);

    const facts = await loadFacts(guest, language);
    if (!facts) return errorResponse("Invitation not found", 404);

    const answerChip = async (c: GuestChip) => {
      const a = buildGuestAnswer(c, facts, dict);
      await telemetry("answer", { outputChars: a.answer.length });
      return json({
        answer: a.answer, known: a.known, chip: c,
        link: a.link, source: "record",
      });
    };

    // Unapproved general-link guest: approval-status only, always.
    if (guest.status === "PENDING_APPROVAL") return answerChip("approval");
    if (chip) return answerChip(chip);

    const q = question ?? "";
    if (detectInjection(q)) {
      await telemetry("refusal", { refusalCode: "R-INJ" });
      return json({
        answer: dict[REFUSAL_KEY["R-INJ"]], known: true,
        refusalCode: "R-INJ", source: "refusal",
      });
    }
    const classified = classifyGuestQuestion(q);
    if (classified.kind === "refusal") {
      await telemetry("refusal", { refusalCode: classified.code });
      return json({
        answer: dict[REFUSAL_KEY[classified.code]], known: true,
        refusalCode: classified.code, source: "refusal",
      });
    }
    if (classified.kind === "chip") return answerChip(classified.chip);

    // Free text: the only path that may spend a model call.
    // Budget guard sheds guest questions first (D-AI2); chips above
    // already answered, so the guest is never left with nothing.
    if (shouldShed("guest-new", await budgetGuardTripped())) {
      await telemetry("answer", { refusalCode: "R-QUOTA", outputChars: dict.askBusy.length });
      return json({ answer: dict.askBusy, known: false, source: "unknown", shed: true });
    }
    const daily = await isRateLimited(
      `aiGuestQaDaily:${scope.scopeHash}`, "aiGuestQaDaily",
    );
    if (daily.limited) {
      await telemetry("refusal", { refusalCode: "R-QUOTA" });
      return rateLimitResponse(daily.retryAfterSeconds);
    }

    const prompt = buildGuestQaPrompt(stripPII(q), facts, language);
    const started = Date.now();
    try {
      const provider = guestQaProvider();
      await countBudgetCall();
      // Cost bound: the prompt asks for <=60 words and the answer
      // is sliced to 600 chars below; 512 output tokens is several
      // times that shape (Arabic included) with thinking headroom.
      const { text, latencyMs } = await provider.generateText(prompt, {
        maxOutputTokens: 512,
      });
      let answer = text.trim();
      if (answer.startsWith("{")) {
        try {
          const p = JSON.parse(answer) as { text?: unknown };
          answer = typeof p.text === "string" ? p.text.trim() : "";
        } catch { answer = ""; }
      }
      if (!answer || isUnsureAnswer(answer)) {
        await telemetry("answer", {
          model: GEMINI_MODEL, outputChars: dict.askUnknown.length, latencyMs,
        });
        return json({ answer: dict.askUnknown, known: false, source: "unknown" });
      }
      // Validate in code: strip invented contacts/PII, cap length,
      // language purity (host-typed names are the only exception).
      const hadContact = containsInventedContact(answer);
      answer = stripPII(answer).replace(/\s{2,}/g, " ").trim().slice(0, 600);
      let scan = answer;
      for (const name of [facts.eventName, facts.venueName, facts.guestName, facts.mealLabel]) {
        if (name) scan = scan.split(name).join(" ");
      }
      const wrongScript = language === "en"
        ? /[\u0600-\u06FF]/.test(scan) : /[A-Za-z]{3,}/.test(scan);
      if (!answer || wrongScript || (hadContact && answer.includes("[removed]"))) {
        await telemetry("answer", {
          model: GEMINI_MODEL, refusalCode: "R-MODEL",
          outputChars: dict.askUnknown.length, latencyMs,
        });
        return json({ answer: dict.askUnknown, known: false, source: "unknown" });
      }
      await telemetry("answer", {
        model: GEMINI_MODEL, outputChars: answer.length, latencyMs,
      });
      return json({ answer, known: true, source: "model" });
    } catch {
      // Model down / no key / quota: the honest unknown, chips live.
      await telemetry("error", {
        model: GEMINI_MODEL, refusalCode: "R-MODEL",
        latencyMs: Date.now() - started,
      });
      return json({ answer: dict.askUnknown, known: false, source: "unknown" });
    }
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
