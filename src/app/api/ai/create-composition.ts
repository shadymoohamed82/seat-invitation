/**
 * AI event-creation composition (check8 slice B, feature
 * boundaries): the VALUE wiring that reads three features at once
 * — seating venues, the organizer profile, saved templates — lives
 * at the app level, the one layer allowed to import feature
 * indexes together. It used to sit in shared ai-create-merge.ts
 * (R5) and the AI feature (R3), which kept the templates shim and
 * three venues/organizer-profiles shim importers alive. The pure
 * extraction/merge/template-base logic stays in
 * src/lib/ai-create-merge.ts; this file only loads context and
 * applies chip taps against live feature reads. Server-only.
 */
import { getVenue, listBuiltInVenues } from "@/features/seating";
import { getOrganizerProfile } from "@/features/organizer";
import { getTemplate, listTemplates } from "@/features/templates";
import { applyTemplateBase, type CreateMergeResult } from "@/lib/ai-create-merge";
import { resolveCreateDate } from "@/lib/ai-create-resolve";
import {
  CREATE_DEFAULT_MEAL_AR,
  CREATE_DEFAULT_MEALS,
  type AiCreateSlots,
} from "@/lib/ai-create-schema";
import { isRetiredVenueId } from "@/lib/shared/event-create-schema";
import type { TemplateSnapshot } from "@/lib/shared/template-types";
import type { Venue } from "@/lib/types";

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
