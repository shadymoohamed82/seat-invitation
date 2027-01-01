"use client";

/**
 * Seating-rules warnings + stored-rules list — extracted
 * verbatim from SeatingRulesPanel.tsx (check8 slice A,
 * god-component split). The panel owns state and passes it
 * down; remove/change/move callbacks stay in the panel.
 * No copy/i18n changes.
 */
import type { CSSProperties } from "react";
import { StateNotice } from "@/components/shared/room-state";
import type { Dict } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import type { SeatingRuleKind } from "@/lib/shared/seating-rule-types";
import {
  chipLabel,
  describeRule,
  warningText,
  type RuleWarningView,
  type SeatingRuleView,
} from "./seating-rules-helpers";

export default function SeatingRulesList({
  dict,
  theme,
  rules,
  hardWarnings,
  softWarnings,
  chipStyle,
  confirmRemoveId,
  setConfirmRemoveId,
  removeRule,
  changeRule,
  scrollToSwap,
  removeError,
  removeRetryable,
  lastRemoveId,
}: {
  dict: Dict;
  theme: VenueTheme;
  rules: SeatingRuleView[];
  hardWarnings: RuleWarningView[];
  softWarnings: RuleWarningView[];
  chipStyle: (kind: SeatingRuleKind) => CSSProperties;
  confirmRemoveId: string | null;
  setConfirmRemoveId: (id: string | null) => void;
  removeRule: (ruleId: string) => Promise<void>;
  changeRule: (rule: SeatingRuleView) => void;
  scrollToSwap: () => void;
  removeError: string | null;
  removeRetryable: boolean;
  lastRemoveId: string | null;
}) {
  return (
    <>
          {(hardWarnings.length > 0 || softWarnings.length > 0) && (
            <div id="seating-rules-warnings" className="mt-3 space-y-2">
              {hardWarnings.map((w) => {
                const rule = rules.find((r) => r.id === w.ruleId);
                return (
                  <div
                    key={w.ruleId}
                    className="rounded-xl border p-3 text-sm"
                    style={{
                      background: `${theme.gold}22`,
                      borderColor: `${theme.gold}88`,
                    }}
                  >
                    <p className="font-semibold">
                      {dict.rulesCannot} — {warningText(dict, w)}
                    </p>
                    {rule && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => changeRule(rule)}
                          className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {dict.rulesChange}
                        </button>
                        <button
                          type="button"
                          onClick={scrollToSwap}
                          className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {dict.rulesMoveGuest}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            confirmRemoveId === rule.id
                              ? void removeRule(rule.id)
                              : setConfirmRemoveId(rule.id)
                          }
                          className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {confirmRemoveId === rule.id
                            ? dict.rulesRemoveConfirm
                            : dict.rulesRemove}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {softWarnings.map((w) => (
                <p key={w.ruleId} className="text-sm chrome-ink-2">
                  {warningText(dict, w)}
                </p>
              ))}
            </div>
          )}

          {rules.length === 0 ? (
            <p className="mt-3 text-sm chrome-ink-2">{dict.rulesEmpty}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm"
                >
                  <span
                    className="inline-flex min-h-11 items-center rounded-full px-2.5 py-1 text-xs font-bold"
                    style={chipStyle(rule.kind)}
                  >
                    {chipLabel(dict, rule.kind)}
                  </span>
                  <span className="min-w-0 flex-1">
                    {describeRule(dict, rule.kind, rule.guestAName, rule.guestBName)}
                    {rule.note ? (
                      <span className="chrome-ink-2"> — {rule.note}</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      confirmRemoveId === rule.id
                        ? void removeRule(rule.id)
                        : setConfirmRemoveId(rule.id)
                    }
                    className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                    style={{ borderColor: `${theme.gold}88` }}
                    aria-label={dict.rulesRemove}
                  >
                    {confirmRemoveId === rule.id
                      ? dict.rulesRemoveConfirm
                      : `× ${dict.rulesRemove}`}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {removeError && (
            <StateNotice tone="danger" className="mt-2">
              {removeError}
              {removeRetryable && lastRemoveId && (
                <button
                  type="button"
                  onClick={() => void removeRule(lastRemoveId as string)}
                  className="ms-2 inline-flex min-h-11 items-center px-2 underline"
                >
                  {dict.tryAgain}
                </button>
              )}
            </StateNotice>
          )}
    </>
  );
}
