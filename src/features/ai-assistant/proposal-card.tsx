/**
 * Assistant panel — proposal card + success card (D-EC1, CARD-DESIGN.md).
 *
 * The proposal card is the confirmation surface and the ONLY surface
 * from which creation happens: a paper-white card on the black panel
 * (both themes), ten rows in the creation form's order, each row
 * editable in place, one "(assumed)" tag form (C-CARD-6), the secret
 * line INSIDE the card foot (C-CARD-9). Below the card, on the black
 * panel: Create this event (the shipped `.btn-gold`, full width) →
 * Not yet → Start over. While streaming there is no Confirm — only
 * the skeleton (ten row skeletons, C-CARD-4) and the waiting line.
 *
 * The card owns its row-edit state and hands the edited proposal
 * back on Confirm / Not yet / manual path. Confirm with an open
 * VALID edit commits it first, then creates; an open INVALID edit
 * blocks the tap and the row says why (C-CARD-12).
 *
 * Row 7 split: skeleton, success card and row helpers live in
 * shared `@/lib/ai-proposal-parts`; this leaf is the editable card.
 */
"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatEventDate, formatEventTime } from "@/lib/i18n-core";
import type {
  AiCreateProposal,
  AiProposalCardProps,
} from "@/lib/ai-panel-types";
import {
  AiProposalSkeleton,
  EVENT_TYPES,
  TIME_CHIPS,
  blockedReasonFor,
  blockingRow,
  chipStyle as chip,
  dateOf,
  isPast,
  makeProposalRowShell,
  makeProposalValueText,
  num,
  typeLabel,
} from "@/lib/ai-proposal-parts";
export { AiCreateSuccessCard } from "@/lib/ai-proposal-parts";



export function AiProposalCard({
  proposal,
  partial,
  streaming,
  creating,
  createError,
  createFailures,
  venues,
  onConfirm,
  onNotYet,
  onStartOver,
  onCreateManually,
  onRetryCreate,
}: AiProposalCardProps) {
  const { dict, lang } = useLang();
  const [edited, setEdited] = useState<AiCreateProposal | null>(proposal);
  const [editingRow, setEditingRow] = useState<string | null>(null);
  const [showSlow, setShowSlow] = useState(false);

  // The proposal arrives once (done + validated); keep the working
  // copy in sync with it, but never overwrite the host's in-place
  // edits with a re-render.
  useEffect(() => {
    if (proposal) setEdited(proposal);
  }, [proposal]);

  // Slow line, once, over ~8 s (CARD-DESIGN §3).
  useEffect(() => {
    setShowSlow(false);
    if (!streaming) return;
    const t = setTimeout(() => setShowSlow(true), 8000);
    return () => clearTimeout(t);
  }, [streaming]);

  const d = dict as unknown as Record<string, string>;
  const assumed = d.aiCreateAssumed;

  // -- Streaming skeleton: ten row skeletons, landed rows as real
  // text, no Confirm (CARD-DESIGN §3, C-CARD-4). -----------------
  if (streaming || !edited) {
    return <AiProposalSkeleton partial={partial ?? null} showSlow={showSlow} onNotYet={onNotYet} />;
  }

  // -- Complete proposal: editable rows + Confirm. -----------------
  const p = edited;
  const blocked = blockingRow(p);
  const blockedReason = blockedReasonFor(blocked, d);
  const openEditInvalid =
    editingRow !== null &&
    ((editingRow === "name" && !p.name.trim()) ||
      (editingRow === "date" && (!p.date || isPast(p))) ||
      (editingRow === "count" && (p.guestCount < 1 || p.guestCount > 1000)) ||
      (editingRow === "meals" &&
        p.meals !== "none" &&
        p.mealNames.some((n) => !n.trim() || n.trim().length > 40)));
  const confirmDisabled = creating || blocked !== null || openEditInvalid;
  const patch = (next: Partial<AiCreateProposal>): void =>
    setEdited({ ...p, ...next });

  const dateObj = dateOf(p);
  const dateValid = !Number.isNaN(dateObj.getTime());
  const past = dateValid && isPast(p);
  const year = dateValid ? dateObj.getFullYear() + 1 : new Date().getFullYear() + 1;

  const rowShell = makeProposalRowShell({ d, editingRow, setEditingRow });
  const valueText = makeProposalValueText(assumed);

  const mealNames = lang === "ar" ? p.mealNamesAr : p.mealNames;
  const mealsValue =
    p.meals === "two"
      ? `${d.aiCreateMealsTwo}: ${mealNames.join(" / ")}`
      : p.meals === "one"
        ? `${d.aiCreateMealsOne}: ${mealNames.join(" / ")}`
        : d.aiCreateMealsNone;

  return (
    <div>
      <p className="text-xs opacity-70">{d.aiCreateProposalIntro}</p>
      <div className="ai-draft-card mt-2 p-4">
        <p
          className="eyebrow text-center opacity-60"
          style={{ color: "var(--ticket-ink)" }}
        >
          {typeLabel(p.eventType, d).toUpperCase()}
        </p>
        <p
          className="mt-1 text-center font-serif text-xl leading-tight"
          style={{ color: "var(--ticket-ink)" }}
        >
          {p.name || "—"}
        </p>
        <div
          className="mx-auto mt-2 h-px w-16"
          style={{ background: "var(--gold-hairline-strong)" }}
        />
        {rowShell(
          d.aiCreateRowName,
          valueText(p.name || "—", p.nameAssumed),
          "name",
          true,
          <input
            type="text"
            value={p.name}
            maxLength={80}
            onChange={(e) => patch({ name: e.target.value, nameAssumed: false })}
            aria-label={d.aiCreateRowName}
            className="w-full rounded-lg border bg-white px-3 py-2 font-serif text-base"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
          />,
        )}
        {blocked === "name" && (
          <p className="py-1 text-xs" style={{ color: "var(--ticket-ink)" }}>
            {d.aiCreateNeedName}
          </p>
        )}
        {rowShell(
          d.aiCreateRowType,
          valueText(typeLabel(p.eventType, d), p.typeAssumed),
          "type",
          true,
          <div className="flex flex-wrap gap-1.5">
            {EVENT_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={p.eventType === t}
                onClick={() => patch({ eventType: t, typeAssumed: false })}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(p.eventType === t)}
              >
                {typeLabel(t, d)}
              </button>
            ))}
          </div>,
        )}
        {rowShell(
          d.aiCreateRowDate,
          dateValid
            ? valueText(formatEventDate(dateObj, lang), false)
            : valueText("—", false),
          "date",
          true,
          <input
            type="date"
            value={p.date.slice(0, 10)}
            onChange={(e) => {
              const day = e.target.value;
              if (!day) return;
              const time = p.date.slice(11, 16) || "19:00";
              patch({ date: `${day}T${time}:00` });
            }}
            aria-label={d.aiCreateRowDate}
            className="w-full rounded-lg border bg-white px-3 py-2 font-serif text-base"
            style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
          />,
        )}
        {past && (
          <div className="py-1">
            <p className="text-xs" style={{ color: "var(--ticket-ink)" }}>
              <span className="line-through opacity-60">
                {formatEventDate(dateObj, lang)}
              </span>{" "}
              {d.aiCreatePastDate
                .replace("{date}", formatEventDate(dateObj, lang))
                .replace("{date}", formatEventDate(new Date(dateObj.getFullYear() + 1, dateObj.getMonth(), dateObj.getDate()), lang))}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const bumped = new Date(
                    dateObj.getFullYear() + 1,
                    dateObj.getMonth(),
                    dateObj.getDate(),
                    dateObj.getHours(),
                    dateObj.getMinutes(),
                  );
                  patch({ date: bumped.toISOString().slice(0, 19) });
                }}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(false)}
              >
                {d.aiCreateYesYear.replace(
                  "{year}",
                  num(year, lang),
                )}
              </button>
              <button
                type="button"
                onClick={() => setEditingRow("date")}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(false)}
              >
                {d.aiCreatePickAnotherDay}
              </button>
            </div>
          </div>
        )}
        {rowShell(
          d.aiCreateRowTime,
          valueText(
            dateValid ? formatEventTime(dateObj, lang) : "—",
            p.timeAssumed,
          ),
          "time",
          true,
          <div className="flex flex-wrap gap-1.5">
            {TIME_CHIPS.map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={p.date.slice(11, 16) === h}
                onClick={() => {
                  const day = p.date.slice(0, 10);
                  patch({ date: `${day}T${h}:00`, timeAssumed: false });
                }}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(p.date.slice(11, 16) === h)}
              >
                {formatEventTime(new Date(`2000-01-01T${h}:00`), lang)}
              </button>
            ))}
            <label className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold" style={chip(false)}>
              {d.aiCreateTimeOther}
              <input
                type="time"
                value={p.date.slice(11, 16)}
                onChange={(e) => {
                  const day = p.date.slice(0, 10);
                  if (!e.target.value || !day) return;
                  patch({ date: `${day}T${e.target.value}:00`, timeAssumed: false });
                }}
                aria-label={d.aiCreateTimeOther}
                className="w-20 bg-transparent"
                style={{ color: "var(--ticket-ink)" }}
              />
            </label>
          </div>,
        )}
        {rowShell(
          d.aiCreateRowPlace,
          valueText(
            p.venueId === null ? d.aiCreateNoHall : (p.venueName ?? "—"),
            p.venueAssumed,
          ),
          "place",
          true,
          <div className="flex flex-wrap gap-1.5">
            {venues.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={p.venueId === v.id}
                onClick={() => {
                  patch({ venueId: v.id, venueName: v.name, venueAssumed: false, seating: v.seating });
                }}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(p.venueId === v.id)}
              >
                {v.name}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={p.venueId === null}
              onClick={() => patch({ venueId: null, venueName: null, venueAssumed: false, seating: null })}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={chip(p.venueId === null)}
            >
              {d.aiCreateNoHall}
            </button>
          </div>,
        )}
        {p.venueId !== null &&
          rowShell(
            d.aiCreateRowSeating,
            valueText(
              p.seating === "round"
                ? d.aiCreateSeatingHallShape
                : d.aiCreateSeatingStanding,
              false,
            ),
            "seating",
            false,
          )}
        {rowShell(
          d.aiCreateRowGuests,
          valueText(
            p.countExact
              ? num(p.guestCount, lang)
              : d.aiCreateCountAround.replace("{n}", num(p.guestCount, lang)),
            false,
          ),
          "count",
          true,
          <div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="−"
                onClick={() =>
                  patch({
                    guestCount: Math.max(1, p.guestCount - 10),
                    countExact: false,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-full border text-lg"
                style={chip(false)}
              >
                −
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={p.guestCount}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) patch({ guestCount: Math.round(n), countExact: true });
                }}
                aria-label={d.aiCreateRowGuests}
                className="w-24 rounded-lg border bg-white px-3 py-2 text-center font-serif text-base"
                style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
              />
              <button
                type="button"
                aria-label="+"
                onClick={() =>
                  patch({
                    guestCount: Math.min(1000, p.guestCount + 10),
                    countExact: false,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-full border text-lg"
                style={chip(false)}
              >
                +
              </button>
            </div>
            <p className="mt-1 text-xs opacity-60">{d.aiCreateGuestsHint}</p>
          </div>,
        )}
        {(blocked === "count" || p.guestCount < 1 || p.guestCount > 1000) && (
          <p className="py-1 text-xs" style={{ color: "var(--ticket-ink)" }}>
            {d.aiCreateCountInvalid}
          </p>
        )}
        {rowShell(
          d.aiCreateRowMeals,
          valueText(mealsValue, p.mealsAssumed),
          "meals",
          true,
          <div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["two", d.aiCreateMealsTwo],
                  ["one", d.aiCreateMealsOne],
                  ["none", d.aiCreateMealsNone],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={p.meals === m}
                  onClick={() => {
                    if (m === "none") {
                      patch({ meals: "none", mealNames: [], mealNamesAr: [], mealsAssumed: false });
                    } else if (m === "one") {
                      patch({
                        meals: "one",
                        mealNames: [p.mealNames[0] ?? "Meat dish"],
                        mealNamesAr: [p.mealNamesAr[0] ?? "طبق لحم"],
                        mealsAssumed: false,
                      });
                    } else {
                      patch({
                        meals: "two",
                        mealNames:
                          p.mealNames.length >= 2
                            ? p.mealNames.slice(0, 2)
                            : ["Meat dish", "Vegetarian dish"],
                        mealNamesAr:
                          p.mealNamesAr.length >= 2
                            ? p.mealNamesAr.slice(0, 2)
                            : ["طبق لحم", "طبق نباتي"],
                        mealsAssumed: false,
                      });
                    }
                  }}
                  className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                  style={chip(p.meals === m)}
                >
                  {label}
                </button>
              ))}
            </div>
            {p.meals !== "none" && (
              <div className="mt-2 space-y-2">
                {(lang === "ar" ? p.mealNamesAr : p.mealNames).map((name, i) => (
                  <input
                    key={i}
                    type="text"
                    value={name}
                    maxLength={40}
                    onChange={(e) => {
                      const next = [...(lang === "ar" ? p.mealNamesAr : p.mealNames)];
                      next[i] = e.target.value;
                      patch(
                        lang === "ar"
                          ? { mealNamesAr: next }
                          : { mealNames: next },
                      );
                    }}
                    aria-label={`${d.aiCreateRowMeals} ${i + 1}`}
                    className="w-full rounded-lg border bg-white px-3 py-2 font-serif text-base"
                    style={{ borderColor: "var(--gold-hairline-strong)", color: "var(--ticket-ink)" }}
                  />
                ))}
              </div>
            )}
          </div>,
        )}
        {blocked === "meals" && (
          <p className="py-1 text-xs" style={{ color: "var(--ticket-ink)" }}>
            {d.aiCreateMealTooLong}
          </p>
        )}
        {rowShell(
          d.aiCreateRowInvitations,
          valueText(
            p.linkMode === "private" ? d.aiCreateLinkPrivate : d.aiCreateLinkGeneral,
            true,
          ),
          "link",
          true,
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["private", d.aiCreateLinkPrivate],
                ["general", d.aiCreateLinkGeneral],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={p.linkMode === m}
                onClick={() => patch({ linkMode: m })}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(p.linkMode === m)}
              >
                {label}
              </button>
            ))}
          </div>,
        )}
        {rowShell(
          d.aiCreateRowDoor,
          valueText(p.doorMode === "qr" ? d.aiCreateDoorQr : d.aiCreateDoorNameList, true),
          "door",
          true,
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["qr", d.aiCreateDoorQr],
                ["name-list", d.aiCreateDoorNameList],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={p.doorMode === m}
                onClick={() => patch({ doorMode: m })}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={chip(p.doorMode === m)}
              >
                {label}
              </button>
            ))}
          </div>,
        )}
        <div
          className="mt-3 border-t pt-2 text-center text-xs opacity-60"
          style={{ borderColor: "var(--gold-hairline)", color: "var(--ticket-ink)" }}
        >
          {d.aiCreateSecretLine}
        </div>
      </div>
      {createError && (
        <div className="mt-3">
          <p className="font-serif text-base leading-relaxed">{d.aiCreateCreateFailed}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {(createFailures ?? 0) < 2 ? (
              <button
                type="button"
                onClick={onRetryCreate}
                className="text-sm font-semibold underline"
              >
                {d.aiWriteTryAgain}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onCreateManually(p)}
              className="text-sm underline opacity-70"
            >
              {d.aiCreateCreateManually}
            </button>
          </div>
        </div>
      )}
      {!createError && (
        <div className="mt-3">
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={() => {
              setEditingRow(null);
              onConfirm(p);
            }}
            className="btn-gold block h-14 w-full rounded-full text-base font-semibold disabled:opacity-40"
          >
            {creating ? d.aiCreateCreating : d.aiCreateConfirmButton}
          </button>
          {blockedReason && !creating && (
            <p className="mt-2 text-center text-xs opacity-70">{blockedReason}</p>
          )}
          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={() => onNotYet(p)}
              className="text-xs underline opacity-70"
            >
              {d.aiCreateCancelButton}
            </button>
          </div>
          <div className="mt-1 text-center">
            <button
              type="button"
              onClick={onStartOver}
              className="text-xs underline opacity-50"
            >
              {d.aiWriteStartOver}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

