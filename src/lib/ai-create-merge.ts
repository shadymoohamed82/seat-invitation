/**
 * AI event-creation extraction + merge (feature-boundaries row 7).
 * The model fills slots from the host's words; the server merges
 * and resolves every value deterministically afterwards. Template
 * base application lives here too (deterministic). Pure/shared
 * only: the live context loaders that read venues + organizer
 * profile + templates together are app composition
 * (src/app/api/ai/create-composition.ts, check8 slice B) — shared
 * code never imports a feature (R5).
 */
import { z } from "@/lib/zod";
import { stripPII } from "@/lib/ai-strip";
import type { AiLanguage } from "@/lib/ai-types";
import type { Venue } from "@/lib/types";
import type { CreateEventBody } from "@/lib/shared/event-create-schema";
import {
  cleanText,
  mealOptionEnSchema,
  nameSchema,
} from "@/lib/sanitize";
import {
  CREATE_DEFAULT_MEAL_AR,
  CREATE_DEFAULT_MEALS,
  CREATE_DEFAULT_TIME,
  CREATE_EVENT_TYPES,
  CREATE_MEAL_CHOICES,
  type AiCreateChip,
  type AiCreateEventType,
  type AiCreateMeals,
  type AiCreateProposal,
  type AiCreateSlots,
} from "@/lib/ai-create-schema";
import {
  matchVenueByName,
  resolveCreateDate,
  resolveCreateTime,
  seatingForVenue,
} from "@/lib/ai-create-resolve";

// ---------------------------------------------------------------------------
// Extraction — the model fills slots from the host's words; the
// server resolves every value deterministically afterwards.
// ---------------------------------------------------------------------------

/** The model's extraction output. Every field nullable: the model
 * reports only what THIS message gave; the server merges with the
 * prior slots. `wantsProposal` = "create it / that's it". Unknown
 * keys are dropped by the zod parse (the write delimiter). */
export const createExtractionSchema = z.object({
  name: z.string().max(120).nullable(),
  dateText: z.string().max(120).nullable(),
  timeText: z.string().max(60).nullable(),
  venueName: z.string().max(120).nullable(),
  guestCount: z.number().int().min(1).max(1000).nullable(),
  countExact: z.boolean(),
  meals: z.enum(["two", "one", "none"]).nullable(),
  mealNames: z.array(z.string().max(60)).max(8).nullable(),
  eventType: z.enum(CREATE_EVENT_TYPES).nullable(),
  templateName: z.string().max(120).nullable(),
  wantsProposal: z.boolean(),
});
export type AiCreateExtraction = z.infer<typeof createExtractionSchema>;

export interface CreatePromptContext {
  venues: Venue[];
  defaultVenueId: string | null;
  templateNames: string[];
  organizerName: string | null;
  now: Date;
}

/**
 * The create-v1 prompt. Minimisation (D-AI1): names + event
 * details only — never phones, codes, tokens, PINs, guest rows,
 * or another organizer's data. The venue list is names +
 * capacities only; the template list is names only.
 */
export function buildCreatePrompt(
  message: string,
  prior: AiCreateSlots,
  ctx: CreatePromptContext,
  language: AiLanguage,
): string {
  const today = ctx.now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const lines: string[] = [
    "You extract event details from the host's message into JSON. You never create anything, never invent a venue, a date, or a name — a field you cannot fill is null.",
    `Today is ${today}. The host writes in ${language === "ar" ? "Arabic" : "English"}.`,
    "Prior details already collected (keep them unless this message changes one):",
    JSON.stringify({
      name: prior.name ?? null,
      date: prior.date ?? null,
      time: prior.time ?? null,
      venueId: prior.venueId ?? null,
      guestCount: prior.guestCount ?? null,
      meals: prior.meals ?? null,
      eventType: prior.eventType ?? null,
      templateName: prior.templateName ?? null,
    }),
    "Halls the host can pick (name — capacity; nothing else exists):",
    // Input cap (template-cap sibling below): the venue list was
    // joined unbounded while template names were capped at
    // 20 x 120. Built-ins are 6 today, so first-20 x 120 chars
    // changes nothing legitimate; resolution (matchVenueByName)
    // still searches the full list server-side, so naming a hall
    // beyond the cap still resolves from the host's own words.
    ctx.venues
      .slice(0, 20)
      .map((v) => `${v.name.slice(0, 120)} — ${v.capacity ?? "?"}`)
      .join("; ") || "No halls.",
  ];
  if (ctx.defaultVenueId) {
    const d = ctx.venues.find((v) => v.id === ctx.defaultVenueId);
    if (d) lines.push(`The host's usual hall is ${d.name.slice(0, 120)}.`);
  }
  if (ctx.templateNames.length > 0) {
    // Input cap (C8): the library is unbounded (listTemplates has
    // no LIMIT) and each name may be 120 chars, so joining all of
    // them grew every create call without limit. First 20 only —
    // callers pass newest-first — each re-capped at the 120-char
    // save rule. Resolution still searches the full library
    // server-side, so naming an older template still works.
    const names = ctx.templateNames
      .slice(0, 20)
      .map((n) => n.slice(0, 120));
    lines.push(`The host's own saved templates: ${names.join(", ")}.`);
  }
  if (ctx.organizerName) {
    lines.push(
      `The organizer is ${ctx.organizerName} — if the host never named the event, you may suggest "<organizer> Annual Dinner" as the name and NOTHING else.`,
    );
  }
  lines.push(
    "Rules: dateText is the host's date words as typed (\"March 20\", \"next Saturday\"); timeText the time words (\"7pm\"); venueName the hall words, or \"no hall\" when the host says there is no hall; guestCount the number the host gave (null when none); countExact is true only when the host gave an exact number (\"150 guests\"), false for \"around 150\"; meals is two/one/none only when the host said so; mealNames only when the host named dishes; eventType only when the host named the kind; templateName only when the host named one of their templates; wantsProposal is true when the host says to create it / that is everything.",
    `Host's message: "${stripPII(message)}"`,
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Merge + template base (deterministic)
// ---------------------------------------------------------------------------

export interface CreateMergeResult {
  slots: AiCreateSlots;
  /** A past date the message gave — the caller asks, never bumps. */
  pastDate: { given: string; suggested: string } | null;
  /** "next month" with no day — the caller asks which Saturday. */
  nextMonth: string | null;
  /** Slots this message changed (for the "Changed — …" line). */
  changed: string[];
}

/**
 * Merge one extraction into the prior slots. Every value is
 * re-resolved deterministically: dates through resolveCreateDate,
 * venues through matchVenueByName, names through the sanitiser +
 * strip. A value that fails validation is dropped (the slot stays
 * as it was) — a bad extraction never corrupts a settled slot.
 * The binding refinement: a slot the host already gave is never
 * re-asked — a changed value replaces it silently (latest wins),
 * and an ambiguous value lands as assumed on the card.
 */
export function mergeCreateSlots(
  prior: AiCreateSlots,
  extracted: AiCreateExtraction,
  ctx: { venues: Venue[]; defaultVenueId: string | null; now?: Date },
): CreateMergeResult {
  const now = ctx.now ?? new Date();
  const slots: AiCreateSlots = { ...prior };
  const changed: string[] = [];
  let pastDate: CreateMergeResult["pastDate"] = null;
  let nextMonth: string | null = null;

  const set = (key: string, apply: () => boolean): void => {
    if (apply()) changed.push(key);
  };

  if (extracted.name) {
    const cleaned = cleanText(stripPII(extracted.name.trim()));
    if (cleaned && nameSchema.safeParse(cleaned).success) {
      set("name", () => {
        if (slots.name === cleaned) return false;
        slots.name = cleaned;
        slots.nameAssumed = false;
        return true;
      });
    }
  }
  if (extracted.dateText) {
    const resolved = resolveCreateDate(extracted.dateText, now);
    if (resolved) {
      if (resolved.nextMonth) {
        // "next month" with no day: not a date yet — the caller
        // asks which Saturday (chips). The slot stays empty.
        nextMonth = resolved.nextMonth;
      } else if (resolved.past) {
        const [y, m, d] = resolved.date.split("-").map(Number);
        const bumped = new Date(y + 1, m - 1, d);
        pastDate = {
          given: resolved.date,
          suggested: `${bumped.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        };
      } else {
        set("date", () => {
          if (slots.date === resolved.date) return false;
          slots.date = resolved.date;
          return true;
        });
      }
    }
  }
  if (extracted.timeText) {
    const resolved = resolveCreateTime(extracted.timeText);
    if (resolved) {
      set("time", () => {
        if (slots.time === resolved.time) return false;
        slots.time = resolved.time;
        slots.timeAssumed = resolved.assumed;
        return true;
      });
    }
  }
  if (extracted.venueName) {
    const matched = matchVenueByName(extracted.venueName, ctx.venues, ctx.defaultVenueId);
    if (matched && "venueId" in matched) {
      set("place", () => {
        if (slots.venueId === matched.venueId) return false;
        slots.venueId = matched.venueId;
        slots.venueAssumed = false;
        return true;
      });
    } else if (matched && "noHall" in matched) {
      set("place", () => {
        if (slots.venueId === null) return false;
        slots.venueId = null;
        slots.venueAssumed = false;
        return true;
      });
    }
  }
  if (extracted.guestCount !== null && extracted.guestCount !== undefined) {
    const count = extracted.guestCount;
    set("count", () => {
      if (slots.guestCount === count) return false;
      slots.guestCount = count;
      slots.countExact = extracted.countExact;
      return true;
    });
  }
  if (extracted.meals) {
    const meals = extracted.meals;
    set("meals", () => {
      if (slots.meals === meals) return false;
      slots.meals = meals;
      slots.mealsAssumed = false;
      if (extracted.mealNames && extracted.mealNames.length > 0) {
        const names = extracted.mealNames
          .map((n) => cleanText(stripPII(n.trim())))
          .filter((n): n is string => !!n && mealOptionEnSchema.safeParse(n).success);
        if (names.length > 0) slots.mealNames = names;
      } else {
        delete slots.mealNames;
        delete slots.mealNamesAr;
      }
      return true;
    });
  }
  if (extracted.eventType) {
    const eventType = extracted.eventType;
    set("type", () => {
      if (slots.eventType === eventType) return false;
      slots.eventType = eventType;
      slots.typeAssumed = false;
      return true;
    });
  }
  if (extracted.templateName) {
    slots.templateName = cleanText(stripPII(extracted.templateName.trim())) || undefined;
  }
  return { slots, pastDate, nextMonth, changed };
}

/**
 * A template is a BASE, never an override: its values fill only
 * slots the host has not given yet, and every one lands as
 * assumed. The snapshot's non-slot fields (seat cap, pick mode,
 * auto-approve, questions, theme, seating-off) ride separately
 * into the confirm — see `templateCreateFields`.
 */
export function applyTemplateBase(
  slots: AiCreateSlots,
  snapshot: {
    hall: { venueId: string; seatingOff?: boolean } | null;
    mealOptions: string[];
    mealOptionsAr: string[];
    linkMode: "private" | "general";
    doorMode: "qr" | "name-list";
    eventType?: AiCreateEventType;
  },
): AiCreateSlots {
  const next: AiCreateSlots = { ...slots };
  if (next.venueId === undefined) {
    next.venueId = snapshot.hall ? snapshot.hall.venueId : null;
    next.venueAssumed = true;
    if (snapshot.hall?.seatingOff) next.seatingOff = true;
  }
  if (next.meals === undefined) {
    next.meals =
      snapshot.mealOptions.length === 0
        ? "none"
        : snapshot.mealOptions.length === 1
          ? "one"
          : "two";
    next.mealNames = snapshot.mealOptions.slice();
    next.mealNamesAr = snapshot.mealOptionsAr.slice();
    next.mealsAssumed = true;
  }
  if (next.linkMode === undefined) next.linkMode = snapshot.linkMode;
  if (next.doorMode === undefined) next.doorMode = snapshot.doorMode;
  if (next.eventType === undefined && snapshot.eventType) {
    next.eventType = snapshot.eventType;
    next.typeAssumed = true;
  }
  return next;
}

/** The template's non-slot fields for the confirm payload. */
export function templateCreateFields(snapshot: {
  seatCap: number | null;
  pickMode: "instant" | "approval";
  autoApproveClean: boolean;
  inviteText: string | null;
  customQuestions: string[];
  themeOverride: {
    bg: string;
    surface: string;
    ink: string;
    muted: string;
    gold: string;
    goldDeep: string;
    burgundy: string;
  } | null;
  approvalExpectation: string | null;
  doorMode: "qr" | "name-list";
  hall: { seatingOff?: boolean } | null;
}): Partial<CreateEventBody> {
  return {
    seatCap: snapshot.seatCap,
    pickMode: snapshot.pickMode,
    autoApproveClean: snapshot.autoApproveClean,
    inviteText: snapshot.inviteText ?? undefined,
    customQuestions: snapshot.customQuestions.length > 0 ? snapshot.customQuestions : undefined,
    themeOverride: snapshot.themeOverride,
    approvalExpectation: snapshot.approvalExpectation,
    seatingOff: snapshot.hall?.seatingOff ?? undefined,
  };
}
