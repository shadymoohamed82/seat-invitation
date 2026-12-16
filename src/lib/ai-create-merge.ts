/**
 * AI event-creation extraction + merge (feature-boundaries row 7).
 * The model fills slots from the host's words; the server merges
 * and resolves every value deterministically afterwards. Template
 * base application lives here too (deterministic).
 */
import { z } from "@/lib/zod";
import { stripPII } from "@/lib/ai-strip";
import type { AiLanguage } from "@/lib/ai-types";
import type { Venue } from "@/lib/types";
import { getVenue, listBuiltInVenues } from "@/lib/venues";
import { getOrganizerProfile } from "@/lib/organizer-profiles";
import { getTemplate, listTemplates } from "@/lib/templates";
import type { TemplateSnapshot } from "@/lib/shared/template-types";
import {
  isRetiredVenueId,
  type CreateEventBody,
} from "@/lib/shared/event-create-schema";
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
    ctx.venues.map((v) => `${v.name} — ${v.capacity ?? "?"}`).join("; ") ||
      "No halls.",
  ];
  if (ctx.defaultVenueId) {
    const d = ctx.venues.find((v) => v.id === ctx.defaultVenueId);
    if (d) lines.push(`The host's usual hall is ${d.name}.`);
  }
  if (ctx.templateNames.length > 0) {
    lines.push(`The host's own saved templates: ${ctx.templateNames.join(", ")}.`);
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
 * B2 — the venue gate (D-EC7, T-EC.9): a venue id the assistant
 * may use is a BUILT-IN venue only, or NULL (no hall). `getVenue`
 * alone cannot tell a built-in from a custom venue — it returns
 * any row, including another organizer's custom hall — so every
 * validation point (chip, assemble, partial display, confirm
 * gate) goes through here: exists + not custom + not retired.
 */
export async function isBuiltInVenueId(id: string): Promise<boolean> {
  const venue = await getVenue(id);
  return !!venue && !venue.isCustom && !isRetiredVenueId(id);
}

/**
 * Apply a chip tap deterministically — no model call. A chip is a
 * promise (D-SH8): its value is validated (venue exists, date
 * parses + is future) and applied, or dropped. `null` clears the
 * slot (the "Pick another day" chip re-asks the date).
 */
export async function applyCreateChipValue(
  prior: AiCreateSlots,
  slot: string,
  value: string | number | null,
  ctx: { venues: Venue[]; accountId: string },
): Promise<{ slots: AiCreateSlots; pastDate: CreateMergeResult["pastDate"] }> {
  const slots: AiCreateSlots = { ...prior };
  let pastDate: CreateMergeResult["pastDate"] = null;
  if (slot === "date") {
    if (value === null) {
      delete slots.date;
    } else if (typeof value === "string") {
      const resolved = resolveCreateDate(value);
      if (resolved && !resolved.nextMonth) {
        if (resolved.past) {
          const [y, m, d] = resolved.date.split("-").map(Number);
          const bumped = new Date(y + 1, m - 1, d);
          pastDate = {
            given: resolved.date,
            suggested: `${bumped.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
          };
        } else {
          slots.date = resolved.date;
        }
      }
    }
    return { slots, pastDate };
  }
  if (slot === "time" && typeof value === "string" && /^\d{2}:\d{2}$/.test(value)) {
    slots.time = value;
    slots.timeAssumed = false;
    return { slots, pastDate };
  }
  if (slot === "place") {
    if (value === null) {
      slots.venueId = null;
      slots.venueAssumed = false;
    } else if (typeof value === "string") {
      if (await isBuiltInVenueId(value)) {
        slots.venueId = value;
        slots.venueAssumed = false;
      }
    }
    return { slots, pastDate };
  }
  if (slot === "count" && typeof value === "number" && value >= 1 && value <= 1000) {
    slots.guestCount = Math.round(value);
    slots.countExact = false;
    return { slots, pastDate };
  }
  if (slot === "meals" && (value === "two" || value === "one" || value === "none")) {
    slots.meals = value;
    slots.mealsAssumed = false;
    if (value !== "none" && !slots.mealNames) {
      slots.mealNames =
        value === "one" ? [CREATE_DEFAULT_MEALS[0]] : [...CREATE_DEFAULT_MEALS];
      slots.mealNamesAr =
        value === "one" ? [CREATE_DEFAULT_MEAL_AR[0]] : [...CREATE_DEFAULT_MEAL_AR];
    }
    if (value === "none") {
      slots.mealNames = [];
      slots.mealNamesAr = [];
    }
    return { slots, pastDate };
  }
  if (slot === "template" && typeof value === "string") {
    const snapshot = await loadOwnedTemplate(value, ctx.accountId);
    if (snapshot) {
      const based = applyTemplateBase(slots, snapshot);
      based.templateId = value;
      return { slots: based, pastDate };
    }
    return { slots, pastDate };
  }
  return { slots, pastDate };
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

// ---------------------------------------------------------------------------
// Context loading (account-scoped, own data only)
// ---------------------------------------------------------------------------

export interface CreateContext {
  venues: Venue[];
  defaultVenueId: string | null;
  defaultMealOptions: string[] | null;
  organizerName: string | null;
  /** The organizer's OWN templates (ids included, for chips). */
  templateNames: { id: string; name: string }[];
}

/** The host's own creation context: built-in halls, organizer
 * defaults, organizer name (for a suggested event name), and the
 * names of their OWN templates. Never another organizer's data. */
export async function loadCreateContext(accountId: string): Promise<CreateContext> {
  const venues = await listBuiltInVenues();
  const profile = await getOrganizerProfile(accountId);
  const templates = await listTemplates(accountId, null);
  return {
    venues,
    defaultVenueId: profile?.defaultVenueId ?? null,
    defaultMealOptions: profile?.defaultMealOptions ?? null,
    organizerName: profile?.displayName ?? profile?.organizationName ?? null,
    templateNames: templates.map((t) => ({ id: t.id, name: t.name })),
  };
}

/**
 * Resolve a template by name among the caller's OWN templates
 * only. A name that matches nothing is null — the caller asks
 * which template (chips of their own), never another organizer's
 * template as a candidate (isolation §7).
 */
export async function resolveOwnTemplateByName(
  name: string,
  accountId: string,
): Promise<
  | { id: string; name: string; snapshot: Parameters<typeof applyTemplateBase>[1] }
  | null
> {
  const templates = await listTemplates(accountId, null);
  const norm = (s: string): string => s.trim().toLowerCase();
  const want = norm(name);
  const found = templates.find(
    (t) => norm(t.name) === want || norm(t.name).includes(want) || want.includes(norm(t.name)),
  );
  if (!found) return null;
  return { id: found.id, name: found.name, snapshot: found.snapshot };
}

/** Load an owned template by id (confirm path) — ownership
 * re-checked server-side, never trusted from the client. The
 * FULL snapshot is returned: the chat path needs the slot base
 * (applyTemplateBase takes a subset) and the confirm path needs
 * the non-slot fields (templateCreateFields). */
export async function loadOwnedTemplate(
  templateId: string,
  accountId: string,
): Promise<TemplateSnapshot | null> {
  const template = await getTemplate(templateId);
  if (!template || template.ownerAccountId !== accountId) return null;
  return template.snapshot;
}

