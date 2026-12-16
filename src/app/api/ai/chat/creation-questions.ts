/**
 * Event-creation question helpers for /api/ai/chat (check6 slice A
 * extraction — verbatim from route.ts): summary formatting, chip
 * options, question copy selection, next-slot order. Copy comes
 * from the dict (EN/AR purity); no i18n strings live here.
 */
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import {
  createPresetSkipsSlot,
  summarizeCreateSlots,
  type AiCreateChip,
  type AiCreateSlots,
  type AiLanguage,
  type ChatCreateSummary,
} from "@/features/ai";
import type { ChatDict } from "./chat-types";

// ---------------------------------------------------------------------------
// Event creation branch (D-EC1–D-EC16) — helpers. The branch itself
// runs inside the stream (below): scope → R-INJ → creation intent
// → this branch, before the writing context (a creation message
// names the host's NEW event, which R-1X must never refuse, and
// PICK_EVENT / R-EMPTY do not apply to a creation flow).
// ---------------------------------------------------------------------------

export function formatCreateSummary(
  slots: AiCreateSlots,
  venues: { id: string; name: string }[],
  language: AiLanguage,
  dict: ChatDict,
): ChatCreateSummary {
  const parts = summarizeCreateSlots(slots, venues);
  const num = (n: number): string =>
    n.toLocaleString(language === "ar" ? "ar-EG" : "en-US");
  let when = "—";
  if (parts.date) {
    const d = new Date(`${parts.date}T${parts.time ?? "19:00"}:00`);
    if (!Number.isNaN(d.getTime())) {
      when = `${formatEventDate(d, language)} · ${formatEventTime(d, language)}`;
    }
  }
  return {
    event: parts.eventName ?? "—",
    when,
    where: parts.noHall ? dict.aiCreateNoHall : (parts.venueName ?? "—"),
    guests:
      parts.guestCount === null
        ? "—"
        : parts.countExact
          ? num(parts.guestCount)
          : language === "ar"
            ? `حوالي ${num(parts.guestCount)}`
            : `~${parts.guestCount}`,
    meals:
      parts.meals === "two"
        ? dict.aiCreateMealsTwo
        : parts.meals === "one"
          ? dict.aiCreateMealsOne
          : parts.meals === "none"
            ? dict.aiCreateMealsNone
            : "—",
  };
}

export function createQuestionChips(
  slot: string,
  opts: {
    venues: { id: string; name: string }[];
    defaultVenueId: string | null;
    language: AiLanguage;
    dict: ChatDict;
    saturdays?: string[];
    templates?: { id: string; name: string }[];
    pastDate?: { given: string; suggested: string };
  },
): AiCreateChip[] {
  if (slot === "date" && opts.saturdays && opts.saturdays.length > 0) {
    return opts.saturdays.map((iso) => {
      const d = new Date(`${iso}T19:00:00`);
      return {
        label: formatEventDate(d, opts.language),
        value: { slot: "date", value: iso },
      };
    });
  }
  if (slot === "time") {
    return ["18:00", "19:00", "20:00"].map((h) => ({
      label: formatEventTime(new Date(`2000-01-01T${h}:00`), opts.language),
      value: { slot: "time", value: h },
    }));
  }
  if (slot === "place") {
    const ordered = [...opts.venues].sort((a, b) =>
      a.id === opts.defaultVenueId ? -1 : b.id === opts.defaultVenueId ? 1 : 0,
    );
    return [
      ...ordered.map((v) => ({
        label: v.name,
        value: { slot: "place", value: v.id },
      })),
      { label: opts.dict.aiCreateNoHall, value: { slot: "place", value: null } },
    ];
  }
  if (slot === "count") {
    return [50, 100, 150, 300].map((n) => ({
      label: opts.dict.aiCreateCountAround.replace(
        "{n}",
        n.toLocaleString(opts.language === "ar" ? "ar-EG" : "en-US"),
      ),
      value: { slot: "count", value: n },
    }));
  }
  if (slot === "meals") {
    return [
      { label: opts.dict.aiCreateMealsTwo, value: { slot: "meals", value: "two" } },
      { label: opts.dict.aiCreateMealsOne, value: { slot: "meals", value: "one" } },
      { label: opts.dict.aiCreateMealsNone, value: { slot: "meals", value: "none" } },
    ];
  }
  if (slot === "template") {
    return (opts.templates ?? []).map((t) => ({
      label: t.name,
      value: { slot: "template", value: t.id },
    }));
  }
  if (slot === "past-date" && opts.pastDate) {
    const year = opts.pastDate.suggested.slice(0, 4);
    return [
      {
        label: opts.dict.aiCreateYesYear.replace(
          "{year}",
          Number(year).toLocaleString(opts.language === "ar" ? "ar-EG" : "en-US"),
        ),
        value: { slot: "date", value: opts.pastDate.suggested },
      },
      {
        label: opts.dict.aiCreatePickAnotherDay,
        value: { slot: "date", value: null },
      },
    ];
  }
  return [];
}

export function createQuestionText(
  slot: string,
  opts: { first: boolean; reask: boolean; dict: ChatDict },
): string {
  switch (slot) {
    case "name":
      return opts.first ? opts.dict.aiCreateAskWhat : opts.dict.aiCreateAskName;
    case "date":
      return opts.reask ? opts.dict.aiCreateAskDateHint : opts.dict.aiCreateAskDate;
    case "time":
      return opts.dict.aiCreateAskTime;
    case "place":
      return opts.reask ? opts.dict.aiCreateAskPlaceAgain : opts.dict.aiCreateAskPlace;
    case "count":
      return opts.reask ? opts.dict.aiCreateAskCountAgain : opts.dict.aiCreateAskCount;
    case "meals":
      return opts.dict.aiCreateAskMeals;
    case "template":
      return opts.dict.aiCreateAskTemplate;
    default:
      return opts.dict.aiCreateAskWhat;
  }
}

/**
 * The next slot to ask, in order (what → when → where → how many
 * → food). An OPTIONAL slot (time, meals) the host dodged — asked
 * last turn, still unset — is skipped once instead of looped on:
 * it lands as an assumed default on the card, where the host can
 * correct it. Required slots are always re-asked.
 */
export function nextCreateSlot(
  slots: AiCreateSlots,
  lastQuestion: string | undefined,
  changedThisTurn: string[],
): string | null {
  const order: Array<{ slot: string; optional: boolean; missing: boolean }> = [
    { slot: "name", optional: false, missing: !slots.name?.trim() },
    { slot: "date", optional: false, missing: !slots.date },
    { slot: "time", optional: true, missing: !slots.time },
    // R2-6: preset opt-in slots (wedding hall/meals) are never
    // asked as required — they land as preset defaults on the card.
    { slot: "place", optional: false, missing: slots.venueId === undefined && !createPresetSkipsSlot(slots.eventType, "place") },
    { slot: "count", optional: false, missing: slots.guestCount === undefined },
    { slot: "meals", optional: true, missing: slots.meals === undefined && !createPresetSkipsSlot(slots.eventType, "meals") },
  ];
  for (const cand of order) {
    if (!cand.missing) continue;
    if (
      cand.optional &&
      lastQuestion === cand.slot &&
      !changedThisTurn.includes(cand.slot)
    ) {
      continue;
    }
    return cand.slot;
  }
  return null;
}
