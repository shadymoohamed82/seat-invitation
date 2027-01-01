"use client";

/**
 * Assistant panel — proposal card parts (skeleton, success, row shell)
 * (feature-boundaries row 7; was inside the 883-line proposal-card
 * leaf). The skeleton: ten row skeletons, landed rows as real
 * text, no Confirm while streaming (CARD-DESIGN §3, C-CARD-4).
 * The success card is chrome, not paper: black card, gold
 * inline-start rule, facts line date · time · place only — the
 * guest count never appears (C-CARD-5, D-EC8).
 */
import type React from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import type {
  AiCreateCreatedEvent,
  AiCreateEventType,
  AiCreateProposal,
} from "@/lib/ai-panel-types";

export const EVENT_TYPES: AiCreateEventType[] = [
  "annual-dinner",
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
  "standing-reception",
  "conference",
  "open-house",
  "custom",
];

export const TIME_CHIPS = ["18:00", "19:00", "20:00"];

export function typeLabel(type: AiCreateEventType, dict: Record<string, string>): string {
  switch (type) {
    case "annual-dinner":
      return dict.eventTypeAnnualDinner;
    case "wedding":
      return dict.eventTypeWedding;
    case "engagement":
      return dict.eventTypeEngagement;
    case "katb-kitab":
      return dict.eventTypeKatbKitab;
    case "henna":
      return dict.eventTypeHenna;
    case "birthday":
      return dict.eventTypeBirthday;
    case "graduation":
      return dict.eventTypeGraduation;
    case "baby-shower":
      return dict.eventTypeBabyShower;
    case "standing-reception":
      return dict.eventTypeStandingReception;
    case "conference":
      return dict.eventTypeConference;
    case "open-house":
      return dict.eventTypeOpenHouse;
    default:
      return dict.eventTypeCustom;
  }
}

export function AiProposalSkeleton({
  partial,
  showSlow,
  onNotYet,
}: {
  partial: Partial<AiCreateProposal> | null;
  showSlow: boolean;
  onNotYet: (proposal: AiCreateProposal | null) => void;
}) {
  const { dict, lang } = useLang();
  const d = dict as unknown as Record<string, string>;
    const landed = partial ?? null;
    const has = (key: keyof AiCreateProposal): boolean =>
      landed !== null && landed[key] !== undefined && landed[key] !== null;
    const row = (label: string, value: string | null): React.ReactNode => (
      <div className="border-b py-2" style={{ borderColor: "var(--gold-hairline)" }}>
        <p className="eyebrow opacity-50">{label}</p>
        {value !== null ? (
          <p className="mt-0.5 font-serif text-base" style={{ color: "var(--ticket-ink)" }}>
            {value}
          </p>
        ) : (
          <div
            className="mt-1.5 h-4 w-2/3 animate-pulse rounded"
            style={{ background: "var(--gold-hairline)" }}
          />
        )}
      </div>
    );
    const landedDate =
      has("date") && landed?.date ? new Date(landed.date) : null;
    return (
      <div>
        <p className="text-xs opacity-70">{d.aiCreateProposalIntro}</p>
        <div className="ai-draft-card mt-2 p-4">
          <p className="text-center font-serif text-lg" style={{ color: "var(--ticket-ink)" }}>
            {has("name") && landed?.name ? landed.name : ""}
          </p>
          {row(d.aiCreateRowName, has("name") ? (landed?.name ?? null) : null)}
          {row(
            d.aiCreateRowType,
            has("eventType") && landed?.eventType
              ? typeLabel(landed.eventType, d)
              : null,
          )}
          {row(
            d.aiCreateRowDate,
            landedDate && !Number.isNaN(landedDate.getTime())
              ? formatEventDate(landedDate, lang)
              : null,
          )}
          {row(
            d.aiCreateRowTime,
            landedDate && !Number.isNaN(landedDate.getTime())
              ? formatEventTime(landedDate, lang)
              : null,
          )}
          {row(
            d.aiCreateRowPlace,
            has("venueId")
              ? landed?.venueId === null
                ? d.aiCreateNoHall
                : (landed?.venueName ?? null)
              : null,
          )}
          {row(
            d.aiCreateRowSeating,
            has("seating")
              ? landed?.seating === "round"
                ? d.aiCreateSeatingHallShape
                : landed?.seating === "standing"
                  ? d.aiCreateSeatingStanding
                  : null
              : null,
          )}
          {row(
            d.aiCreateRowGuests,
            has("guestCount") && landed?.guestCount !== undefined
              ? landed.countExact
                ? num(landed.guestCount, lang)
                : d.aiCreateCountAround.replace("{n}", num(landed.guestCount, lang))
              : null,
          )}
          {row(
            d.aiCreateRowMeals,
            has("meals") && landed?.meals
              ? landed.meals === "two"
                ? d.aiCreateMealsTwo
                : landed.meals === "one"
                  ? d.aiCreateMealsOne
                  : d.aiCreateMealsNone
              : null,
          )}
          {row(
            d.aiCreateRowInvitations,
            has("linkMode") && landed?.linkMode
              ? landed.linkMode === "private"
                ? d.aiCreateLinkPrivate
                : d.aiCreateLinkGeneral
              : null,
          )}
          {row(
            d.aiCreateRowDoor,
            has("doorMode") && landed?.doorMode
              ? landed.doorMode === "qr"
                ? d.aiCreateDoorQr
                : d.aiCreateDoorNameList
              : null,
          )}
        </div>
        <p className="mt-2 text-xs opacity-80">
          {showSlow ? d.aiWriteLoadingSlow : d.aiCreateLoadingProposal}
        </p>
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => onNotYet(null)}
            className="text-xs underline opacity-70"
          >
            {d.aiCreateCancelButton}
          </button>
        </div>
      </div>
    );
}

/**
 * The success card (CARD-DESIGN §2.2): black with a gold left rule
 * (inline-start side, so it mirrors in AR). Facts line is date ·
 * time · place only, from the created record. Never a secret, link,
 * code, or PIN.
 */
export function AiCreateSuccessCard({
  created,
  onViewDashboard,
  onAddGuests,
  onDraftInvite,
  onDismiss,
}: {
  created: AiCreateCreatedEvent;
  onViewDashboard: () => void;
  onAddGuests: () => void;
  onDraftInvite: () => void;
  onDismiss: () => void;
}) {
  const { dict, lang } = useLang();
  const d = dict as unknown as Record<string, string>;
  const dateObj = new Date(created.date);
  const facts = d.aiCreateSuccessFacts
    .replace("{date}", Number.isNaN(dateObj.getTime()) ? created.date : formatEventDate(dateObj, lang))
    .replace("{time}", created.time)
    .replace("{place}", created.place ?? d.aiCreateNoHall);
  return (
    <div
      className="mt-2 rounded-xl border p-4"
      style={{
        borderColor: "var(--gold-hairline-strong)",
        borderInlineStartWidth: 3,
        borderInlineStartColor: "var(--brand-gold)",
      }}
    >
      <p className="font-serif text-lg leading-snug">
        {d.aiCreateSuccessTitle.replace("{name}", created.name)}
      </p>
      <p className="mt-1 text-sm opacity-70">{facts}</p>
      <p className="mt-2 text-xs opacity-60">{d.aiCreateSecretLineShort}</p>
      <div className="mt-3 space-y-2">
        <button
          type="button"
          onClick={onViewDashboard}
          className="btn-primary block w-full rounded-full px-4 py-2 text-sm font-semibold"
        >
          {d.aiCreateViewDashboard}
        </button>
        <button
          type="button"
          onClick={onAddGuests}
          className="block w-full rounded-full border px-4 py-2 text-sm font-semibold"
          style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--brand-ivory)" }}
        >
          {d.aiCreateAddGuests}
        </button>
        <div className="flex items-center justify-center gap-4 pt-1">
          <button type="button" onClick={onDraftInvite} className="text-xs underline opacity-70">
            {d.aiCreateDraftInvite}
          </button>
          <button type="button" onClick={onDismiss} className="text-xs underline opacity-50">
            {d.aiPanelDismiss}
          </button>
        </div>
      </div>
    </div>
  );
}

export function num(n: number, lang: "en" | "ar"): string {
  return n.toLocaleString(lang === "ar" ? "ar-EG" : "en-US");
}

export function dateOf(proposal: AiCreateProposal): Date {
  return new Date(proposal.date);
}

export function isPast(proposal: AiCreateProposal): boolean {
  return dateOf(proposal).getTime() < Date.now();
}

/** The first blocking row, in card order — the disabled reason names it. */
export function blockingRow(
  p: AiCreateProposal,
): "name" | "date" | "place" | "count" | "meals" | null {
  if (!p.name.trim()) return "name";
  if (!p.date || isPast(p)) return "date";
  if (p.venueId === undefined) return "place";
  if (p.guestCount < 1 || p.guestCount > 1000) return "count";
  if (
    p.meals !== "none" &&
    p.mealNames.some((n) => !n.trim() || n.trim().length > 40)
  ) {
    return "meals";
  }
  return null;
}


export function chipStyle(active: boolean): React.CSSProperties {
  return {
    borderColor: "var(--gold-hairline-strong)",
    color: "var(--ticket-ink)",
    background: active ? "var(--gold-hairline)" : "transparent",
  };
}

export function makeProposalRowShell(deps: {
  d: Record<string, string>;
  editingRow: string | null;
  setEditingRow: (row: string | null) => void;
}) {
  const { d, editingRow, setEditingRow } = deps;
  return (
    label: string,
    value: React.ReactNode,
    rowKey: string,
    editable: boolean,
    editor?: React.ReactNode,
  ): React.ReactNode => (
    <div className="border-b py-2" style={{ borderColor: "var(--gold-hairline)" }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="eyebrow opacity-50">{label}</p>
          <div className="mt-0.5">{value}</div>
        </div>
        {editable && (
          <button
            type="button"
            onClick={() => setEditingRow(editingRow === rowKey ? null : rowKey)}
            className="flex h-11 shrink-0 items-center px-2 text-xs font-semibold"
            style={{ color: "var(--brand-gold-deep)" }}
            aria-label={`${d.aiCreateChangeRow} — ${label}`}
          >
            {editingRow === rowKey ? d.aiCreateRowDone : d.aiCreateChangeRow}
          </button>
        )}
      </div>
      {editingRow === rowKey && editor && <div className="mt-2">{editor}</div>}
    </div>
  );
}

export function makeProposalValueText(assumed: string) {
  return (text: string, showAssumed: boolean): React.ReactNode => (
    <p className="font-serif text-base" style={{ color: "var(--ticket-ink)" }}>
      {text}{" "}
      {showAssumed && <span className="text-xs opacity-60">{assumed}</span>}
    </p>
  );
}

/** The disabled-Confirm reason line for the first blocking row. */
export function blockedReasonFor(
  blocked: ReturnType<typeof blockingRow>,
  d: Record<string, string>,
): string | null {
  return blocked === "name"
    ? d.aiCreateNeedName
    : blocked === "date"
      ? d.aiCreateNeedDate
      : blocked === "place"
        ? d.aiCreateNeedPlace
        : blocked === "count"
          ? d.aiCreateNeedCount
          : blocked === "meals"
            ? d.aiCreateRowNeedsFix
            : null;
}
