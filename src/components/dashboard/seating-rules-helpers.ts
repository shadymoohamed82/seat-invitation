/**
 * Seating-rules helpers — extracted verbatim from
 * SeatingRulesPanel.tsx (check8 slice A, god-component split):
 * the view types, rule kinds, pair/table matching, and the
 * dictionary renderers (describe / chip / warning / overlap),
 * and the two bounded load fetches.
 * No copy/i18n changes; guests never see rules.
 */
import type { Dict } from "@/lib/i18n-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS } from "@/components/ui";
import { hostFetch } from "@/lib/host-client";
import type { GuestView, TableWithSeats } from "@/lib/types";
// Check7 slice B: SeatingRuleKind is defined once, in shared
// (seating-rule-types.ts) — imported directly, no legacy shim
// (shared components cannot import a feature, R5).
import type { SeatingRuleKind } from "@/lib/shared/seating-rule-types";

export interface SeatingRuleView {
  id: string;
  kind: SeatingRuleKind;
  guestAId: string;
  guestAName: string;
  guestBId: string | null;
  guestBName: string | null;
  note: string | null;
}

export interface RuleWarningView {
  ruleId: string;
  kind: SeatingRuleKind;
  guestAName: string;
  guestBName: string | null;
  message: string;
  severity: "hard" | "soft";
}

export const HARD_KINDS: SeatingRuleKind[] = ["must_together", "must_apart"];
export const ALL_KINDS: SeatingRuleKind[] = [
  "must_together",
  "prefer_near",
  "must_apart",
  "vip_near_stage",
];

export function samePair(
  rule: SeatingRuleView,
  aId: string,
  bId: string | null,
): boolean {
  if (!bId) return false;
  return (
    (rule.guestAId === aId && rule.guestBId === bId) ||
    (rule.guestAId === bId && rule.guestBId === aId)
  );
}

/** Table labels embedded in a server warning message ("… at T-01 and T-02."). */
export function tablesIn(message: string): string[] {
  return message.match(/[A-Za-z]+-\d+/g) ?? [];
}

export function describeRule(
  dict: Dict,
  kind: SeatingRuleKind,
  aName: string,
  bName: string | null,
): string {
  switch (kind) {
    case "must_together":
      return dict.rulesRuleTogether
        .replace("{a}", aName)
        .replace("{b}", bName ?? "");
    case "prefer_near":
      return dict.rulesRuleNear
        .replace("{a}", aName)
        .replace("{b}", bName ?? "");
    case "must_apart":
      return dict.rulesRuleApart
        .replace("{a}", aName)
        .replace("{b}", bName ?? "");
    case "vip_near_stage":
      return dict.rulesRuleVip.replace("{a}", aName);
  }
}

export function chipLabel(dict: Dict, kind: SeatingRuleKind): string {
  const type =
    kind === "must_together"
      ? dict.rulesChipTogether
      : kind === "prefer_near"
        ? dict.rulesChipNear
        : kind === "must_apart"
          ? dict.rulesChipApart
          : dict.rulesChipVip;
  const strength = HARD_KINDS.includes(kind)
    ? dict.rulesHard
    : dict.rulesSoft;
  return `${type} · ${strength}`;
}

/** Render a server warning in the current language (the server
    message is English; the table labels inside it are codes, not
    words, so they survive the translation). */
export function warningText(dict: Dict, w: RuleWarningView): string {
  const tables = tablesIn(w.message);
  const a = w.guestAName;
  const b = w.guestBName ?? "";
  switch (w.kind) {
    case "must_together":
      return tables.length >= 2
        ? dict.rulesWarnTogether
            .replace("{a}", a)
            .replace("{b}", b)
            .replace("{tableA}", tables[0])
            .replace("{tableB}", tables[1])
        : dict.rulesWarnGeneric;
    case "prefer_near":
      return tables.length >= 2
        ? dict.rulesWarnNear
            .replace("{a}", a)
            .replace("{b}", b)
            .replace("{tableA}", tables[0])
            .replace("{tableB}", tables[1])
        : dict.rulesWarnGeneric;
    case "must_apart":
      return tables.length >= 1
        ? dict.rulesWarnApart
            .replace("{a}", a)
            .replace("{b}", b)
            .replace("{table}", tables[0])
        : dict.rulesWarnGeneric;
    case "vip_near_stage":
      return tables.length >= 1
        ? dict.rulesWarnVip
            .replace("{a}", a)
            .replace("{table}", tables[0])
        : dict.rulesWarnGeneric;
  }
}

/** A soft-vs-hard triangle: the new pair (p, q) plus an existing
    must-together edge and an existing must-apart edge over the same
    third guest — satisfiable only with luck. A warning, not a refusal. */
export function findOverlap(
  addType: SeatingRuleKind,
  pickedIds: string[],
  rules: SeatingRuleView[],
  guestById: Map<string, GuestView>,
): { a: string; b: string; c: string } | null {
  if (addType === "vip_near_stage" || pickedIds.length < 2) return null;
  const isTogether = (x: string, y: string) =>
    rules.some(
      (r) => r.kind === "must_together" && samePair(r, x, y),
    );
  const isApart = (x: string, y: string) =>
    rules.some((r) => r.kind === "must_apart" && samePair(r, x, y));
  const thirdIds = new Set<string>();
  for (const r of rules) {
    if (r.guestAId) thirdIds.add(r.guestAId);
    if (r.guestBId) thirdIds.add(r.guestBId);
  }
  for (let i = 0; i < pickedIds.length - 1; i++) {
    const p = pickedIds[i];
    const q = pickedIds[i + 1];
    for (const z of thirdIds) {
      if (z === p || z === q) continue;
      if (isTogether(p, z) && isApart(q, z))
        return {
          a: guestById.get(p)?.name ?? p,
          c: guestById.get(z)?.name ?? z,
          b: guestById.get(q)?.name ?? q,
        };
      if (isTogether(q, z) && isApart(p, z))
        return {
          a: guestById.get(q)?.name ?? q,
          c: guestById.get(z)?.name ?? z,
          b: guestById.get(p)?.name ?? p,
        };
    }
  }
  return null;
}

/**
 * The rules + warnings load. S-27 (L-11): ends within 10 s — on a
 * timeout the panel's tryAgain button re-runs this same call.
 * Throws on a failed fetch; the panel maps that to its load error.
 */
export async function fetchSeatingRules(eventId: string): Promise<{
  rules: SeatingRuleView[];
  warnings: RuleWarningView[];
}> {
  const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
  try {
    const res = await hostFetch(
      `/api/events/${eventId}/seating-rules`, eventId,
      { signal: wait.signal },
    );
    if (!res.ok) throw new Error("rules fetch failed");
    const data = (await res.json().catch(() => null)) as {
      rules?: unknown; warnings?: unknown;
    } | null;
    // A 200 without both lists is a failed load, not "no rules"
    // (which would invite adding a duplicate/conflicting rule).
    if (!data || !Array.isArray(data.rules) || !Array.isArray(data.warnings)) {
      throw new Error("rules fetch shape");
    }
    return {
      rules: data.rules as SeatingRuleView[],
      warnings: data.warnings as RuleWarningView[],
    };
  } finally {
    wait.done();
  }
}

/**
 * Largest table, for the must-together size check at add time.
 * A failed fetch only disables that one check — the panel still
 * works, so this never throws. S-27 (L-11): bounded at 10 s too,
 * so a hung fetch cannot hold the panel's load open.
 */
export async function fetchLargestTable(
  eventId: string,
): Promise<number | null> {
  const tableWait = startWaitTimeout(LOAD_TIMEOUT_MS);
  try {
    const res = await hostFetch(`/api/events/${eventId}`, eventId, {
      signal: tableWait.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as { tables?: unknown };
      const tables = Array.isArray(data.tables) ? data.tables as TableWithSeats[] : [];
      const sizes = tables.map((t) => t.seats?.length ?? 0);
      if (sizes.length > 0) return Math.max(...sizes);
    }
  } catch {
    // No largest-table check; the engine still refuses impossible seats.
  } finally {
    tableWait.done();
  }
  return null;
}
