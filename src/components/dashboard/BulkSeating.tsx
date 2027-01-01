"use client";

/**
 * Bulk host-seating + auto-seat (v2.6 UI, P1-2).
 *
 * Two honest tools, both reviewed before anything is applied:
 * 1. "Seat this group at table X" — the host picks an unplaced group
 *    and a table with enough free seats; Apply seats the whole group
 *    there, one assign call per guest (the existing host-assign API —
 *    keep-apart and the accessible hold-back still refuse, per seat).
 * 2. "Seat everyone unplaced" — the suggestions engine plans the
 *    whole room; the host reviews the plan grouped by table and
 *    applies it per group, never silently and never all at once.
 * A group that does not fit a table says so instead of splitting.
 */
import { useEffect, useMemo, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS } from "@/components/ui";
import { PendingHairline } from "@/components/shared/loading";
import { StateNotice, VerdictLine } from "@/components/shared/room-state";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";
import type { Suggestion } from "./SuggestionsSection";

/** The rule shapes the bulk picker reads (same GET the rules panel uses). */
interface BulkRuleView {
  id: string;
  kind: "must_together" | "prefer_near" | "must_apart" | "vip_near_stage";
  guestAId: string;
  guestAName: string;
  guestBId: string | null;
  guestBName: string | null;
}

interface VerdictReason {
  /** Short rule sentence, for the picker badge. */
  short: string;
  /** Full sentence with the table, for the detail line. */
  detail: string;
}

type Verdict =
  | { level: "fits"; reasons: VerdictReason[] }
  | { level: "soft"; reasons: VerdictReason[] }
  | { level: "blocked"; blockedKind: "apart" | "together"; reasons: VerdictReason[] };

export default function BulkSeating({
  guests,
  tables,
  suggestions,
  onRefreshSuggestions,
  onApplySuggestion,
  onAssign,
  theme,
  eventId,
}: {
  guests: GuestView[];
  tables: TableWithSeats[];
  suggestions: Suggestion[];
  onRefreshSuggestions: () => void;
  onApplySuggestion: (s: Suggestion) => void;
  /** Assign one guest to one seat id (the existing assign call). */
  onAssign: (guestId: string, seatId: string) => Promise<boolean>;
  theme: VenueTheme;
  /** Optional: the event id for the rules fetch. When omitted it is
      read from the guests (every guest carries its event id), so the
      verdicts work without a Dashboard change. */
  eventId?: string;
}) {
  const { dict, lang } = useLang();
  const resolvedEventId = eventId ?? guests[0]?.eventId ?? null;
  const [rules, setRules] = useState<BulkRuleView[]>([]);
  // A failed rules load is not "no rules": until a load succeeds the
  // picker must not claim a table fits the rules, and a failed reload
  // keeps the known rules standing beside the honest notice + retry.
  const [rulesKnown, setRulesKnown] = useState(false);
  const [rulesFailed, setRulesFailed] = useState(false);
  const [rulesBusy, setRulesBusy] = useState(false);
  const [rulesAttempt, setRulesAttempt] = useState(0);
  // Per-table rule verdicts (§b.3): the rules for this event, read
  // client-side from the same seating-rules GET the panel uses. The
  // backend is untouched — the verdict is a pre-check; the assign
  // API still refuses a hard-rule breach per seat, so seating stays
  // available while the rules are unknown.
  useEffect(() => {
    if (!resolvedEventId) return;
    let cancelled = false;
    setRulesBusy(true);
    // S-27 (L-11): the background rules prefetch is bounded at
    // 10 s — a timeout lands in the same honest failure as offline.
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    void hostFetch(
      `/api/events/${resolvedEventId}/seating-rules`,
      resolvedEventId,
      { signal: wait.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error("seating-rules load failed");
        return res.json();
      })
      .then((data: { rules?: BulkRuleView[] } | null) => {
        if (cancelled) return;
        if (!data || !Array.isArray(data.rules)) {
          setRulesFailed(true);
          return;
        }
        setRules(data.rules);
        setRulesKnown(true);
        setRulesFailed(false);
      })
      .catch(() => {
        if (!cancelled) setRulesFailed(true);
      })
      .finally(() => {
        wait.done();
        if (!cancelled) setRulesBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedEventId, rulesAttempt]);
  const unplaced = useMemo(
    () =>
      guests.filter(
        (g) => g.status !== "DECLINED" && g.seats.length === 0 && g.mode !== "assigned",
      ),
    [guests],
  );
  // Groups of unplaced guests, by their group name (or "no group").
  const groups = useMemo(() => {
    const map = new Map<string, GuestView[]>();
    for (const g of unplaced) {
      const key = g.group?.trim() || "";
      const list = map.get(key) ?? [];
      list.push(g);
      map.set(key, list);
    }
    return [...map.entries()].map(([name, members]) => ({ name, members }));
  }, [unplaced]);

  const [groupName, setGroupName] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [showPlan, setShowPlan] = useState(false);
  // A soft-rule break is never applied silently: the first tap shows
  // the break and asks, the second tap seats them anyway.
  const [softConfirm, setSoftConfirm] = useState(false);

  const freeSeatsOf = (table: TableWithSeats) =>
    table.seats.filter((s) => s.status === "FREE");

  const chosenGroup = groups.find((g) => g.name === groupName);
  const chosenTable = tables.find((t) => t.label === tableLabel);
  const fits =
    chosenGroup && chosenTable
      ? freeSeatsOf(chosenTable).length >= chosenGroup.members.length
      : false;

  // Where each guest sits, and each table's order in the hall (tables
  // next to each other in this list are neighbouring tables).
  const tableOfGuest = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of guests) {
      for (const s of g.seats) map.set(g.id, s.tableLabel);
    }
    return map;
  }, [guests]);
  const tableIndex = useMemo(() => {
    const map = new Map<string, number>();
    tables.forEach((t, i) => map.set(t.label, i));
    return map;
  }, [tables]);

  /** The rule verdict for seating `members` at `table` (§b.3).
      Blocked = a hard rule would break (must-apart with someone at
      this table, or a must-together partner seated at another table).
      Soft = a prefer-near partner sits further than a neighbouring
      table, or a VIP-near-stage guest would sit past the front two
      table rows. Otherwise the table fits the rules. */
  function verdictFor(
    table: TableWithSeats,
    members: GuestView[],
  ): Verdict {
    const memberIds = new Set(members.map((m) => m.id));
    const reasons: VerdictReason[] = [];
    let blockedKind: "apart" | "together" | null = null;
    for (const m of members) {
      for (const rule of rules) {
        const otherId =
          rule.guestAId === m.id
            ? rule.guestBId
            : rule.guestBId === m.id
              ? rule.guestAId
              : null;
        if (rule.kind === "vip_near_stage") {
          if (rule.guestAId === m.id) {
            const idx = tableIndex.get(table.label) ?? 0;
            if (idx >= 2) {
              reasons.push({
                short: dict.rulesRuleVip.replace("{a}", m.name),
                detail: dict.bulkVerdictWhyVip.replace("{a}", m.name),
              });
            }
          }
          continue;
        }
        if (!otherId) continue;
        const other = guests.find((g) => g.id === otherId);
        if (!other) continue;
        const otherTable = tableOfGuest.get(otherId);
        if (rule.kind === "must_apart") {
          if (memberIds.has(otherId)) {
            blockedKind = "apart";
            reasons.push({
              short: dict.rulesRuleApart
                .replace("{a}", m.name)
                .replace("{b}", other.name),
              detail: dict.rulesRuleApart
                .replace("{a}", m.name)
                .replace("{b}", other.name),
            });
          } else if (otherTable === table.label) {
            blockedKind = "apart";
            reasons.push({
              short: dict.rulesRuleApart
                .replace("{a}", m.name)
                .replace("{b}", other.name),
              detail: dict.rulesWarnApart
                .replace("{a}", m.name)
                .replace("{b}", other.name)
                .replace("{table}", table.label),
            });
          }
        } else if (rule.kind === "must_together") {
          if (
            otherTable &&
            otherTable !== table.label &&
            !memberIds.has(otherId)
          ) {
            blockedKind = blockedKind ?? "together";
            reasons.push({
              short: dict.rulesRuleTogether
                .replace("{a}", m.name)
                .replace("{b}", other.name),
              detail: dict.rulesWarnTogether
                .replace("{a}", m.name)
                .replace("{b}", other.name)
                .replace("{tableA}", table.label)
                .replace("{tableB}", otherTable),
            });
          }
        } else if (rule.kind === "prefer_near") {
          if (
            otherTable &&
            otherTable !== table.label &&
            !memberIds.has(otherId)
          ) {
            const idx = tableIndex.get(table.label) ?? 0;
            const otherIdx = tableIndex.get(otherTable) ?? 0;
            if (Math.abs(idx - otherIdx) > 1) {
              reasons.push({
                short: dict.rulesRuleNear
                  .replace("{a}", m.name)
                  .replace("{b}", other.name),
                detail: dict.bulkVerdictWhyNear
                  .replace("{a}", m.name)
                  .replace("{b}", other.name)
                  .replace("{table}", otherTable),
              });
            }
          }
        }
      }
    }
    if (blockedKind) return { level: "blocked", blockedKind, reasons };
    if (reasons.length > 0) return { level: "soft", reasons };
    return { level: "fits", reasons: [] };
  }

  const chosenVerdict =
    chosenGroup && chosenTable
      ? verdictFor(chosenTable, chosenGroup.members)
      : null;

  // F-3: the Seat button says why it cannot be tapped yet, in
  // priority order — no group, no table, not enough free seats, or
  // a hard-rule block (reusing the badge text). Shown only while
  // the button is disabled for a missing choice, never while busy.
  const seatDisabledReason: string | null = busy
    ? null
    : !chosenGroup
      ? dict.bulkNeedGroup
      : !chosenTable
        ? dict.bulkNeedTable
        : !fits
          ? dict.bulkNeedSeats
          : chosenVerdict?.level === "blocked"
            ? chosenVerdict.blockedKind === "apart"
              ? dict.bulkVerdictBlockedApart
              : dict.bulkVerdictBlockedTogether
            : null;

  /** The picker badge for a table, for the group currently picked. */
  function tableBadge(table: TableWithSeats): string | null {
    if (!chosenGroup) return null;
    const v = verdictFor(table, chosenGroup.members);
    // No fits claim until the rules have actually been read.
    if (v.level === "fits") return rulesKnown ? dict.bulkVerdictFits : null;
    if (v.level === "soft")
      return dict.bulkVerdictSoft.replace(
        "{reason}",
        v.reasons.map((r) => r.short).join(", "),
      );
    return v.blockedKind === "apart"
      ? dict.bulkVerdictBlockedApart
      : dict.bulkVerdictBlockedTogether;
  }

  function tableBlocked(table: TableWithSeats): boolean {
    if (!chosenGroup) return false;
    return verdictFor(table, chosenGroup.members).level === "blocked";
  }

  async function seatGroup() {
    if (!chosenGroup || !chosenTable || !fits || busy) return;
    // A blocked table can never be seated (the picker disables it;
    // this is the guard for a stale selection after the group changed).
    if (chosenVerdict?.level === "blocked") {
      setRefused(chosenVerdict.reasons.map((r) => r.detail).join(" "));
      return;
    }
    // A soft break needs an explicit second tap naming the break.
    if (chosenVerdict?.level === "soft" && !softConfirm) {
      setSoftConfirm(true);
      return;
    }
    setBusy(true);
    setDone(null);
    setRefused(null);
    setSoftConfirm(false);
    const free = freeSeatsOf(chosenTable);
    let seated = 0;
    // S-27 (L-11): a failed assign must end the wait, not stick the
    // button busy — the timeout itself lives in the parent's assign
    // (Dashboard/useDashboard, not this file); what this file owns
    // is failing gracefully. The group + table selection is
    // preserved, so re-tapping Seat re-runs the same seating.
    try {
      for (let i = 0; i < chosenGroup.members.length; i++) {
        const ok = await onAssign(chosenGroup.members[i].id, free[i].id);
        if (!ok) {
          setRefused(
            `${chosenGroup.members[i].name} — ${dict.errorWhy}`,
          );
          break;
        }
        seated++;
      }
    } catch {
      setRefused(dict.errorWhy);
    } finally {
      setBusy(false);
    }
    if (seated === chosenGroup.members.length) setDone(dict.bulkApplied);
  }

  // The auto-seat plan, grouped by table so the host reviews a table
  // at a time — "Apply this group" seats one table's guests.
  const planByTable = useMemo(() => {
    const map = new Map<string, Suggestion[]>();
    for (const s of suggestions) {
      const list = map.get(s.tableLabel) ?? [];
      list.push(s);
      map.set(s.tableLabel, list);
    }
    return [...map.entries()];
  }, [suggestions]);

  if (guests.length === 0) return null;

  return (
    <section aria-label={dict.bulkTitle}>
      {unplaced.length > 0 && (
        <VerdictLine dataAttrs={{ "data-seat-remaining": true }}>
          {lang === "ar"
            ? `لسه ${unplaced.reduce((n, g) => n + g.partySize, 0)} شخص من غير مكان`
            : `${unplaced.reduce((n, g) => n + g.partySize, 0)} people still need a place`}
        </VerdictLine>
      )}
      {unplaced.length === 0 ? (
        <p className="mt-2 text-sm chrome-ink-2">{dict.noUnseated}</p>
      ) : (
        <>
          {rulesFailed && (
            <StateNotice tone="danger" className="mt-3">
              {dict.rulesLoadFailed}{" "}
              <button
                type="button"
                onClick={() => setRulesAttempt((n) => n + 1)}
                disabled={rulesBusy}
                className="underline disabled:opacity-50"
              >
                {dict.tryAgain}
              </button>
            </StateNotice>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold">{dict.bulkGroupLabel}</span>
              <select
                aria-label={dict.bulkGroupLabel}
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setDone(null);
                  setRefused(null);
                  setSoftConfirm(false);
                }}
                className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                <option value="">{dict.chooseOption}</option>
                {groups.map((g) => (
                  <option key={g.name || "nogroup"} value={g.name}>
                    {g.name || dict.group} ({g.members.length})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{dict.bulkTableLabel}</span>
              <select
                aria-label={dict.bulkTableLabel}
                value={tableLabel}
                onChange={(e) => {
                  setTableLabel(e.target.value);
                  setDone(null);
                  setRefused(null);
                  setSoftConfirm(false);
                }}
                className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                <option value="">{dict.chooseOption}</option>
                {tables.map((t) => {
                  const badge = tableBadge(t);
                  return (
                    <option
                      key={t.id}
                      value={t.label}
                      disabled={tableBlocked(t)}
                    >
                      {t.label} —{" "}
                      {dict.bulkFreeSeats.replace("{count}", String(freeSeatsOf(t).length))}
                      {badge ? ` — ${badge}` : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
          {chosenGroup && chosenTable && !fits && (
            <StateNotice tone="danger" className="mt-2">
              {dict.partyLimitTitle} —{" "}
              {dict.bulkFreeSeats.replace("{count}", String(freeSeatsOf(chosenTable).length))}
            </StateNotice>
          )}
          {chosenGroup && chosenTable && fits && chosenVerdict && (
            <div className="mt-2 text-sm">
              {chosenVerdict.level === "fits" ? (
                rulesKnown ? (
                  <p className="font-semibold">{dict.bulkVerdictFits}</p>
                ) : null
              ) : chosenVerdict.level === "soft" ? (
                <p className="font-semibold">
                  {dict.bulkVerdictSoft.replace(
                    "{reason}",
                    chosenVerdict.reasons.map((r) => r.short).join(", "),
                  )}
                  {chosenVerdict.reasons.map((r) => (
                    <span key={r.detail} className="block font-normal chrome-ink-2">
                      {r.detail}
                    </span>
                  ))}
                </p>
              ) : (
                <p className="font-semibold" style={{ color: "var(--chrome-danger)" }}>
                  {chosenVerdict.blockedKind === "apart"
                    ? dict.bulkVerdictBlockedApart
                    : dict.bulkVerdictBlockedTogether}
                  {chosenVerdict.reasons.map((r) => (
                    <span key={r.detail} className="block font-normal">
                      {r.detail}
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
          {softConfirm && chosenVerdict?.level === "soft" && (
            <StateNotice tone="accent" className="mt-2">
              {dict.bulkSoftConfirm.replace(
                "{reason}",
                chosenVerdict.reasons.map((r) => r.short).join(", "),
              )}
            </StateNotice>
          )}
          <button
            type="button"
            onClick={seatGroup}
            disabled={
              busy ||
              !chosenGroup ||
              !chosenTable ||
              !fits ||
              chosenVerdict?.level === "blocked"
            }
            aria-busy={busy}
            className="relative mt-3 inline-flex min-h-11 items-center justify-center overflow-hidden rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
          >
            {softConfirm && chosenVerdict?.level === "soft"
              ? dict.bulkSeatAnyway
              : dict.bulkSeatGroup}
            {busy && <PendingHairline />}
          </button>
          {seatDisabledReason && (
            <p className="mt-2 text-sm chrome-ink-2">{seatDisabledReason}</p>
          )}
          {done && <StateNotice tone="success" className="mt-2">{done}</StateNotice>}
          {refused && <StateNotice tone="danger" className="mt-2">{refused}</StateNotice>}

          <div className="mt-5 border-t pt-4" style={{ borderColor: `${theme.gold}44` }}>
            <button
              type="button"
              onClick={() => {
                onRefreshSuggestions();
                setShowPlan(true);
              }}
              className="btn-secondary rounded-full border px-4 py-2.5 text-sm font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {dict.bulkAutoSeat}
            </button>
            {showPlan && (
              <div className="mt-3">
                <p className="text-sm font-semibold">{dict.bulkReviewPlan}</p>
                {planByTable.length === 0 ? (
                  <p className="mt-2 text-sm chrome-ink-2">{dict.noSuggestions}</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {planByTable.map(([label, list]) => (
                      <li key={label} className="rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
                        <span>
                          <strong dir="ltr">{label}</strong> —{" "}
                          {list.map((s) => s.guestName).join(", ")}
                        </span>
                        <button
                          type="button"
                          onClick={() => list.forEach((s) => onApplySuggestion(s))}
                          className="ms-3 inline-flex min-h-11 items-center rounded-full px-3 py-1.5 text-xs font-bold"
                          style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
                        >
                          {dict.bulkApplyGroup}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
