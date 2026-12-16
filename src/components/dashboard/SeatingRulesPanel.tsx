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
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatRulesCount } from "@/lib/i18n-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS, SAVE_TIMEOUT_MS } from "@/components/ui";
import { DelayedLoading, PendingHairline, SkeletonRows } from "@/components/shared/loading";
import { withHost, hostFetch } from "@/lib/host-client"
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";
// Row 3 (c): SeatingRuleKind is defined once, in the seating
// feature — this panel imports the type through the legacy shim
// (shared components cannot import a feature index directly, R5;
// the shim re-exports the seating public API).
import type { SeatingRuleKind } from "@/lib/seating-rules";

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

const HARD_KINDS: SeatingRuleKind[] = ["must_together", "must_apart"];
const ALL_KINDS: SeatingRuleKind[] = [
  "must_together",
  "prefer_near",
  "must_apart",
  "vip_near_stage",
];

function samePair(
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
function tablesIn(message: string): string[] {
  return message.match(/[A-Za-z]+-\d+/g) ?? [];
}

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
    // S-27 (L-11): the rules load ends within 10 s — on a timeout
    // the existing tryAgain button below re-runs this same call.
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/events/${eventId}/seating-rules`, eventId,
        { signal: wait.signal },
      );
      if (!res.ok) throw new Error("rules fetch failed");
      const data = (await res.json()) as {
        rules: SeatingRuleView[];
        warnings: RuleWarningView[];
      };
      setRules(data.rules ?? []);
      setWarnings(data.warnings ?? []);
    } catch {
      setLoadError(true);
    } finally {
      wait.done();
      setLoading(false);
    }
    // Largest table, for the must-together size check at add time.
    // A failed fetch only disables that one check — the panel still works.
    // S-27 (L-11): bounded at 10 s too, so a hung fetch cannot hold
    // the panel's load open.
    const tableWait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await hostFetch(`/api/events/${eventId}`, eventId, {
        signal: tableWait.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { tables?: TableWithSeats[] };
        const sizes = (data.tables ?? []).map((t) => t.seats.length);
        if (sizes.length > 0) setLargestTable(Math.max(...sizes));
      }
    } catch {
      // No largest-table check; the engine still refuses impossible seats.
    } finally {
      tableWait.done();
    }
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

  const describeRule = useCallback(
    (
      kind: SeatingRuleKind,
      aName: string,
      bName: string | null,
    ): string => {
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
    },
    [dict],
  );

  const chipLabel = useCallback(
    (kind: SeatingRuleKind): string => {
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
    },
    [dict],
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

  /** Render a server warning in the current language (the server
      message is English; the table labels inside it are codes, not
      words, so they survive the translation). */
  const warningText = useCallback(
    (w: RuleWarningView): string => {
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
    },
    [dict],
  );

  const picked = pickedIds
    .map((id) => guestById.get(id))
    .filter((g): g is GuestView => g !== undefined);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligible.filter(
      (g) =>
        !pickedIds.includes(g.id) &&
        (q === "" || g.name.toLowerCase().includes(q)),
    );
  }, [eligible, pickedIds, search]);

  const explain =
    addType === "must_together"
      ? dict.rulesExplainTogether
      : addType === "prefer_near"
        ? dict.rulesExplainNear
        : addType === "must_apart"
          ? dict.rulesExplainApart
          : dict.rulesExplainVip;

  /** A soft-vs-hard triangle: the new pair (p, q) plus an existing
      must-together edge and an existing must-apart edge over the same
      third guest — satisfiable only with luck. A warning, not a refusal. */
  const overlap = useMemo((): { a: string; b: string; c: string } | null => {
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
  }, [addType, pickedIds, rules, guestById]);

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
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          const serverError = data?.error ?? "";
          if (/already exists/.test(serverError)) {
            failed = dict.rulesDuplicate;
          } else if (/remove it first/.test(serverError)) {
            const opposite =
              addType === "must_together" ? "must_apart" : "must_together";
            failed = dict.rulesConflict.replace(
              "{existing}",
              describeRule(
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
    if (!res.ok) {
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
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** The swap section has no anchor id of its own (Dashboard-owned),
      so "Move a guest" scrolls to the section whose heading is the
      swap heading. If it is ever given id="swap", that anchor wins. */
  function scrollToSwap(): void {
    const anchored = document.getElementById("swap");
    if (anchored) {
      anchored.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    for (const section of [...document.querySelectorAll("section")]) {
      const heading = section.querySelector("h2");
      if (heading && heading.textContent?.trim() === dict.swapSeats) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
  }

  const hardWarnings = warnings.filter((w) => w.severity === "hard");
  const softWarnings = warnings.filter((w) => w.severity === "soft");

  return (
    <section
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.rulesTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.rulesWhat}</p>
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
            className="underline"
          >
            {dict.tryAgain}
          </button>
        </p>
      ) : (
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
                      {dict.rulesCannot} — {warningText(w)}
                    </p>
                    {rule && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => changeRule(rule)}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: `${theme.gold}88` }}
                        >
                          {dict.rulesChange}
                        </button>
                        <button
                          type="button"
                          onClick={scrollToSwap}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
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
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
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
                  {warningText(w)}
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
                    className="rounded-full px-2.5 py-1 text-xs font-bold"
                    style={chipStyle(rule.kind)}
                  >
                    {chipLabel(rule.kind)}
                  </span>
                  <span className="min-w-0 flex-1">
                    {describeRule(rule.kind, rule.guestAName, rule.guestBName)}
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
                    className="rounded-full border px-3 py-1.5 text-xs font-semibold"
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
            <p className="mt-2 text-sm font-semibold text-red-800">
              {removeError}
              {removeRetryable && lastRemoveIdRef.current && (
                <button
                  type="button"
                  onClick={() => void removeRule(lastRemoveIdRef.current as string)}
                  className="ms-2 underline"
                >
                  {dict.tryAgain}
                </button>
              )}
            </p>
          )}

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
                      className="ms-1 font-bold"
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
              <p className="mt-2 text-sm font-semibold text-red-800" role="alert">
                {addError}
                {addRetryable && (
                  <button
                    type="button"
                    onClick={() => void addRule()}
                    className="ms-2 underline"
                  >
                    {dict.tryAgain}
                  </button>
                )}
              </p>
            )}
            {addDone && (
              <p className="mt-2 text-sm font-semibold">{addDone}</p>
            )}
            <button
              type="button"
              onClick={() => void addRule()}
              disabled={busy || pickedIds.length === 0}
              aria-busy={busy}
              className="relative mt-3 overflow-hidden rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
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
      )}
    </section>
  );
}
