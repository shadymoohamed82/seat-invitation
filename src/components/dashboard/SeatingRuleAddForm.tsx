"use client";

/**
 * Seating-rule add form — extracted verbatim from
 * SeatingRulesPanel.tsx (check8 slice A, god-component split):
 * rule type, guest search/pick, overlap warning, add outcome.
 * The panel owns state and the add itself. No copy/i18n changes.
 */
import type { RefObject } from "react";
import { PendingHairline } from "@/components/shared/loading";
import { StateNotice } from "@/components/shared/room-state";
import type { Dict } from "@/lib/i18n-client";
import type { GuestView, VenueTheme } from "@/lib/types";
import type { SeatingRuleKind } from "@/lib/shared/seating-rule-types";
import { ALL_KINDS } from "./seating-rules-helpers";

export default function SeatingRuleAddForm({
  dict,
  theme,
  formRef,
  addType,
  setAddType,
  explain,
  search,
  setSearch,
  filtered,
  picked,
  pickedIds,
  setPickedIds,
  overlap,
  addError,
  addRetryable,
  addDone,
  setAddError,
  setAddDone,
  busy,
  addRule,
}: {
  dict: Dict;
  theme: VenueTheme;
  formRef: RefObject<HTMLDivElement | null>;
  addType: SeatingRuleKind;
  setAddType: (kind: SeatingRuleKind) => void;
  explain: string;
  search: string;
  setSearch: (value: string) => void;
  filtered: GuestView[];
  picked: GuestView[];
  pickedIds: string[];
  setPickedIds: (ids: string[]) => void;
  overlap: { a: string; b: string; c: string } | null;
  addError: string | null;
  addRetryable: boolean;
  addDone: string | null;
  setAddError: (value: string | null) => void;
  setAddDone: (value: string | null) => void;
  busy: boolean;
  addRule: () => Promise<void>;
}) {
  return (
    <>
          <div ref={formRef} className="mt-4 border-t pt-4" style={{ borderColor: `${theme.gold}44` }}>
            <h3 className="text-base font-semibold">{dict.rulesAddTitle}</h3>
            <label className="mt-3 block">
              <span className="text-sm font-semibold">{dict.rulesTypeLabel}</span>
              <select
                aria-label={dict.rulesTypeLabel}
                value={addType}
                onChange={(e) => {
                  setAddType(e.target.value as SeatingRuleKind);
                  setAddError(null);
                  setAddDone(null);
                }}
                className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                {ALL_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k === "must_together"
                      ? dict.rulesChipTogether
                      : k === "prefer_near"
                        ? dict.rulesChipNear
                        : k === "must_apart"
                          ? dict.rulesChipApart
                          : dict.rulesChipVip}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-sm chrome-ink-2">{explain}</p>

            <span className="mt-3 block text-sm font-semibold">
              {dict.rulesPickGuests}
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.rulesSearchGuests}
              className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            />
            <select
              aria-label={dict.rulesPickGuests}
              value=""
              disabled={
                addType === "vip_near_stage" && pickedIds.length >= 1
              }
              onChange={(e) => {
                const id = e.target.value;
                if (id && !pickedIds.includes(id)) {
                  setPickedIds([...pickedIds, id]);
                  setAddError(null);
                  setAddDone(null);
                }
              }}
              className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm disabled:opacity-50"
              style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
            >
              <option value="">{dict.chooseOption}</option>
              {filtered.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} —{" "}
                  {dict.rulesPartyOf.replace("{n}", String(g.partySize))}
                </option>
              ))}
            </select>
            {picked.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {picked.map((g) => (
                  <span
                    key={g.id}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                  >
                    {g.name} —{" "}
                    {dict.rulesPartyOf.replace("{n}", String(g.partySize))}
                    <button
                      type="button"
                      onClick={() =>
                        setPickedIds(pickedIds.filter((id) => id !== g.id))
                      }
                      aria-label={`${dict.rulesRemove} ${g.name}`}
                      className="ms-1 inline-flex min-h-11 min-w-11 items-center justify-center font-bold"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {overlap && (
              <p className="mt-2 text-sm font-semibold" style={{ color: "var(--chrome-accent-strong)" }}>
                {dict.rulesOverlapWarning
                  .replace("{a}", overlap.a)
                  .replace("{c}", overlap.c)
                  .replace("{b}", overlap.b)}
              </p>
            )}
            {addError && (
              <StateNotice tone="danger" className="mt-2">
                {addError}
                {addRetryable && (
                  <button
                    type="button"
                    onClick={() => void addRule()}
                    className="ms-2 inline-flex min-h-11 items-center px-2 underline"
                  >
                    {dict.tryAgain}
                  </button>
                )}
              </StateNotice>
            )}
            {addDone && (
              <StateNotice tone="success" className="mt-2">{addDone}</StateNotice>
            )}
            <button
              type="button"
              onClick={() => void addRule()}
              disabled={busy || pickedIds.length === 0}
              aria-busy={busy}
              className="relative mt-3 inline-flex min-h-11 items-center justify-center overflow-hidden rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
              style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
            >
              {dict.rulesAdd}
              {busy && <PendingHairline />}
            </button>
            {/* v2.23 (F7): a disabled Add rule must say why — the rule
                needs one guest (VIP near stage) or at least two. */}
            {!busy && pickedIds.length === 0 && (
              <p className="mt-2 text-sm chrome-ink-2">
                {addType === "vip_near_stage" ? dict.rulesPickOne : dict.rulesPickTwo}
              </p>
            )}
          </div>
    </>
  );
}
