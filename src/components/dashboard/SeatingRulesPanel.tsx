"use client";

/**
 * Seating rules panel (v2.8 Wave 2, product-design §b.2 + §b.4.1).
 *
 * The one place the host states seating rules: four kinds, two
 * strengths (hard = a constraint no seating path may violate, soft =
 * a score the engine tries to satisfy). Guests never see rules —
 * this panel lives on the host dashboard only.
 *
 * The v2.7 backend stores ONE PAIR per rule, so a multi-guest group
 * is added as a chain of pairwise rules (A–B, B–C, …) in the order
 * picked. The suggestions engine merges the chain into one unit
 * (union-find over must_together), so the group still seats together.
 * The header count counts stored pairwise rules.
 *
 * Add-time checks, in order: guest count for the kind; a must-together
 * group bigger than the largest table is refused with the reason and
 * the softer rule offered instead; a direct contradiction (must-together
 * vs must-apart for the same pair) is refused naming both rules; a
 * soft-vs-hard triangle is a warning, not a refusal — the host can
 * still add it. Server refusals are mapped onto the same dictionary
 * messages, so the panel stays language-pure in both languages.
 *
 * Check8 slice A: helpers + load fetches (seating-rules-helpers),
 * the warnings/list (SeatingRulesList) and the add form
 * (SeatingRuleAddForm) live in sibling modules — extracted
 * verbatim, behaviour identical; this file keeps state, load,
 * add/remove and composition.
 */
import { searchNamesFolded } from "@/lib/shared/guest-filter";
import { scrollBehavior } from "@/components/shared/room-state";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatRulesCount } from "@/lib/i18n-client";
import { startWaitTimeout, SAVE_TIMEOUT_MS } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { hostFetch } from "@/lib/host-client";
import type { GuestView, VenueTheme } from "@/lib/types";
// Check7 slice B: SeatingRuleKind is defined once, in shared
// (seating-rule-types.ts) — this panel imports it directly, no
// legacy shim (shared components cannot import a feature, R5).
import type { SeatingRuleKind } from "@/lib/shared/seating-rule-types";
import {
  HARD_KINDS,
  describeRule,
  fetchLargestTable,
  fetchSeatingRules,
  findOverlap,
  samePair,
  type RuleWarningView,
  type SeatingRuleView,
} from "./seating-rules-helpers";
import SeatingRulesList from "./SeatingRulesList";
import SeatingRuleAddForm from "./SeatingRuleAddForm";

export type { RuleWarningView, SeatingRuleView } from "./seating-rules-helpers";

export default function SeatingRulesPanel({
  eventId,
  guests,
  theme,
}: {
  eventId: string;
  guests: GuestView[];
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const [rules, setRules] = useState<SeatingRuleView[]>([]);
  const [warnings, setWarnings] = useState<RuleWarningView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [largestTable, setLargestTable] = useState<number | null>(null);
  const [addType, setAddType] = useState<SeatingRuleKind>("must_together");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  // S-27 (L-11): only a timed-out / unreachable add is retryable —
  // validation and server refusals are not, and the picked guests
  // are preserved on failure so the retry re-runs the same add.
  const [addRetryable, setAddRetryable] = useState(false);
  const [addDone, setAddDone] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  // S-27 (L-11): same for remove — the last rule the remove retry
  // re-runs, set only on a timed-out / unreachable remove.
  const [removeRetryable, setRemoveRetryable] = useState(false);
  const lastRemoveIdRef = useRef<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await fetchSeatingRules(eventId);
      setRules(data.rules);
      setWarnings(data.warnings);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
    const largest = await fetchLargestTable(eventId);
    if (largest !== null) setLargestTable(largest);
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const guestById = useMemo(() => {
    const map = new Map<string, GuestView>();
    for (const g of guests) map.set(g.id, g);
    return map;
  }, [guests]);

  const eligible = useMemo(
    () => guests.filter((g) => g.status !== "DECLINED"),
    [guests],
  );

  const chipStyle = (kind: SeatingRuleKind): React.CSSProperties =>
    kind === "must_apart"
      ? { background: theme.burgundy, color: "var(--ivory-on-burgundy)" }
      : kind === "prefer_near"
        ? {
            background: "transparent",
            color: "var(--chrome-ink)",
            border: `1px solid ${theme.gold}`,
          }
        : { background: theme.gold, color: "var(--ink-on-gold)" };

  const hardCount = rules.filter((r) => HARD_KINDS.includes(r.kind)).length;
  const softCount = rules.length - hardCount;

  // Guests already seated against a hard rule (§b.3): distinct seated
  // guests named in a hard warning. The panel never unseats anyone —
  // rules apply to new seating only.
  const seatedAgainst = useMemo(() => {
    const ids = new Set<string>();
    for (const w of warnings) {
      if (w.severity !== "hard") continue;
      const rule = rules.find((r) => r.id === w.ruleId);
      if (!rule) continue;
      for (const gid of [rule.guestAId, rule.guestBId]) {
        if (!gid) continue;
        const g = guestById.get(gid);
        if (g && g.seats.length > 0) ids.add(gid);
      }
    }
    return ids.size;
  }, [warnings, rules, guestById]);

  const picked = pickedIds
    .map((id) => guestById.get(id))
    .filter((g): g is GuestView => g !== undefined);

  const filtered = useMemo(() => {
    // Name-system: folded literal search (فاطمه finds فاطمة) — no
    // one-edit widening here; picking a rule's guest stays exact.
    const pool = eligible.filter((g) => !pickedIds.includes(g.id));
    if (search.trim() === "") return pool;
    return searchNamesFolded(pool, search, (g) => g.name);
  }, [eligible, pickedIds, search]);

  const explain =
    addType === "must_together"
      ? dict.rulesExplainTogether
      : addType === "prefer_near"
        ? dict.rulesExplainNear
        : addType === "must_apart"
          ? dict.rulesExplainApart
          : dict.rulesExplainVip;

  const overlap = useMemo(
    () => findOverlap(addType, pickedIds, rules, guestById),
    [addType, pickedIds, rules, guestById],
  );

  async function addRule(): Promise<void> {
    setAddError(null);
    setAddRetryable(false);
    setAddDone(null);
    // Guest count for the kind.
    if (addType === "vip_near_stage") {
      if (pickedIds.length !== 1) {
        setAddError(dict.rulesPickOne);
        return;
      }
    } else if (pickedIds.length < 2) {
      setAddError(dict.rulesPickTwo);
      return;
    }
    // A must-together group bigger than the largest table is refused
    // at add time, with the softer rule offered instead (§b.2).
    if (addType === "must_together" && largestTable !== null) {
      const total = picked.reduce((n, g) => n + g.partySize, 0);
      if (total > largestTable) {
        setAddError(
          dict.rulesTooBig
            .replace("{count}", String(total))
            .replace("{max}", String(largestTable)),
        );
        return;
      }
    }
    // Pairs to store: one per link in the picked chain (single pair
    // for vip_near_stage, which names one guest only).
    const pairs: { aId: string; bId: string | null }[] =
      addType === "vip_near_stage"
        ? [{ aId: pickedIds[0], bId: null }]
        : pickedIds.slice(0, -1).map((aId, i) => ({
            aId,
            bId: pickedIds[i + 1],
          }));
    // Direct contradiction, caught before the server: the opposite
    // hard rule for the same pair already exists — name both rules.
    for (const { aId, bId } of pairs) {
      const opposite =
        addType === "must_together"
          ? "must_apart"
          : addType === "must_apart"
            ? "must_together"
            : null;
      if (opposite) {
        const clash = rules.find(
          (r) => r.kind === opposite && samePair(r, aId, bId),
        );
        if (clash) {
          setAddError(
            dict.rulesConflict.replace(
              "{existing}",
              describeRule(
                dict,
                clash.kind,
                clash.guestAName,
                clash.guestBName,
              ),
            ),
          );
          return;
        }
      }
      if (addType === "vip_near_stage") {
        const dup = rules.find(
          (r) => r.kind === "vip_near_stage" && r.guestAId === aId,
        );
        if (dup) {
          setAddError(dict.rulesDuplicate);
          return;
        }
      }
    }
    setBusy(true);
    let added = 0;
    let failed: string | null = null;
    let failedNetwork = false;
    try {
      for (const { aId, bId } of pairs) {
        // S-27 (L-11): each rule save ends within 15 s.
        const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
        let res: Response;
        try {
          res = await hostFetch(
            `/api/events/${eventId}/seating-rules`, eventId,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: wait.signal,
              body: JSON.stringify({
                kind: addType,
                guestAId: aId,
                guestBId: bId,
              }),
            },
          );
        } finally {
          wait.done();
        }
        const data = (await res.json().catch(() => null)) as {
          error?: string; rule?: { id?: unknown };
        } | null;
        if (!res.ok || typeof data?.rule?.id !== "string") {
          const serverError = data?.error ?? "";
          if (/already exists/.test(serverError)) {
            failed = dict.rulesDuplicate;
          } else if (/remove it first/.test(serverError)) {
            const opposite =
              addType === "must_together" ? "must_apart" : "must_together";
            failed = dict.rulesConflict.replace(
              "{existing}",
              describeRule(
                dict,
                opposite as SeatingRuleKind,
                guestById.get(aId)?.name ?? "",
                bId ? (guestById.get(bId)?.name ?? "") : null,
              ),
            );
          } else {
            failed = dict.rulesAddFailed;
          }
          break;
        }
        added++;
      }
    } catch {
      // Unreachable or timed out mid-chain — the picked guests are
      // preserved, so the retry re-runs the same add. (A pair added
      // before the failure stays added; the retry meets it as
      // "already exists" and names it, and the refreshed list shows
      // what landed.)
      failed = dict.rulesAddFailed;
      failedNetwork = true;
    }
    setBusy(false);
    await load();
    if (failed) {
      setAddError(failed);
      setAddRetryable(failedNetwork);
      return;
    }
    setPickedIds([]);
    setSearch("");
    setAddDone(
      added > 1
        ? dict.rulesAddedMany.replace("{count}", String(added))
        : dict.rulesAdded,
    );
  }

  async function removeRule(ruleId: string): Promise<void> {
    setRemoveError(null);
    setRemoveRetryable(false);
    lastRemoveIdRef.current = ruleId;
    // S-27 (L-11): the remove ends within 15 s.
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    let res: Response;
    try {
      res = await hostFetch(
        `/api/events/${eventId}/seating-rules?ruleId=${encodeURIComponent(ruleId)}`,
        eventId,
        { method: "DELETE", signal: wait.signal },
      );
    } catch {
      // Unreachable or timed out — the rule is untouched, so the
      // retry re-runs the same remove.
      setRemoveError(dict.rulesRemoveFailed);
      setRemoveRetryable(true);
      setConfirmRemoveId(null);
      return;
    } finally {
      wait.done();
    }
    const data = await res.json().catch(() => null) as
      { removed?: unknown } | null;
    if (!res.ok || data?.removed !== true) {
      setRemoveError(dict.rulesRemoveFailed);
      setConfirmRemoveId(null);
      return;
    }
    setConfirmRemoveId(null);
    setAddDone(dict.rulesRemoved);
    await load();
  }

  /** Prefill the add form from an unsatisfiable rule, so the host can
      restate it; the old rule stays until the host removes it. */
  function changeRule(rule: SeatingRuleView): void {
    setAddType(rule.kind);
    setPickedIds(
      [rule.guestAId, rule.guestBId].filter(
        (id): id is string => id !== null,
      ),
    );
    setAddError(null);
    setAddDone(null);
    formRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  }

  /** The swap section has no anchor id of its own (Dashboard-owned),
      so "Move a guest" scrolls to the section whose heading is the
      swap heading. If it is ever given id="swap", that anchor wins. */
  function scrollToSwap(): void {
    const anchored = document.getElementById("swap");
    if (anchored) {
      anchored.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      return;
    }
    for (const section of [...document.querySelectorAll("section")]) {
      const heading = section.querySelector("h2");
      if (heading && heading.textContent?.trim() === dict.swapSeats) {
        section.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
        return;
      }
    }
  }

  const hardWarnings = warnings.filter((w) => w.severity === "hard");
  const softWarnings = warnings.filter((w) => w.severity === "soft");

  return (
    <section aria-label={dict.rulesTitle}>
      <p className="text-sm chrome-ink-2">{dict.rulesWhat}</p>
      <p className="mt-2 text-sm font-semibold">
        {formatRulesCount(rules.length, hardCount, softCount, lang)}
      </p>
      <p className="mt-1 text-sm chrome-ink-2">{dict.rulesApplyToNew}</p>
      {seatedAgainst > 0 && (
        <p className="mt-1 text-sm font-semibold">
          {dict.rulesSeatedAgainst.replace(
            "{count}",
            String(seatedAgainst),
          )}
        </p>
      )}

      {loading ? (
        <DelayedLoading><SkeletonRows rows={2} label={dict.nightBeingSet} className="mt-3" /></DelayedLoading>
      ) : loadError ? (
        <p className="mt-3 text-sm font-semibold">
          {dict.rulesLoadFailed}{" "}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center underline"
          >
            {dict.tryAgain}
          </button>
        </p>
      ) : (
        <>
          <SeatingRulesList
            dict={dict}
            theme={theme}
            rules={rules}
            hardWarnings={hardWarnings}
            softWarnings={softWarnings}
            chipStyle={chipStyle}
            confirmRemoveId={confirmRemoveId}
            setConfirmRemoveId={setConfirmRemoveId}
            removeRule={removeRule}
            changeRule={changeRule}
            scrollToSwap={scrollToSwap}
            removeError={removeError}
            removeRetryable={removeRetryable}
            lastRemoveId={lastRemoveIdRef.current}
          />

          <SeatingRuleAddForm
            dict={dict}
            theme={theme}
            formRef={formRef}
            addType={addType}
            setAddType={setAddType}
            explain={explain}
            search={search}
            setSearch={setSearch}
            filtered={filtered}
            picked={picked}
            pickedIds={pickedIds}
            setPickedIds={setPickedIds}
            overlap={overlap}
            addError={addError}
            addRetryable={addRetryable}
            addDone={addDone}
            setAddError={setAddError}
            setAddDone={setAddDone}
            busy={busy}
            addRule={addRule}
          />
        </>
      )}
    </section>
  );
}
