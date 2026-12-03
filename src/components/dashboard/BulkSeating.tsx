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
import { useMemo, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import type { GuestView, TableWithSeats, VenueTheme } from "@/lib/types";
import type { Suggestion } from "./SuggestionsSection";

export default function BulkSeating({
  guests,
  tables,
  suggestions,
  onRefreshSuggestions,
  onApplySuggestion,
  onAssign,
  theme,
}: {
  guests: GuestView[];
  tables: TableWithSeats[];
  suggestions: Suggestion[];
  onRefreshSuggestions: () => void;
  onApplySuggestion: (s: Suggestion) => void;
  /** Assign one guest to one seat id (the existing assign call). */
  onAssign: (guestId: string, seatId: string) => Promise<boolean>;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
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

  const freeSeatsOf = (table: TableWithSeats) =>
    table.seats.filter((s) => s.status === "FREE");

  const chosenGroup = groups.find((g) => g.name === groupName);
  const chosenTable = tables.find((t) => t.label === tableLabel);
  const fits =
    chosenGroup && chosenTable
      ? freeSeatsOf(chosenTable).length >= chosenGroup.members.length
      : false;

  async function seatGroup() {
    if (!chosenGroup || !chosenTable || !fits || busy) return;
    setBusy(true);
    setDone(null);
    setRefused(null);
    const free = freeSeatsOf(chosenTable);
    let seated = 0;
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
    if (seated === chosenGroup.members.length) setDone(dict.bulkApplied);
    setBusy(false);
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
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.bulkTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.bulkWhat}</p>
      {unplaced.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">{dict.noUnseated}</p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-semibold">{dict.bulkGroupLabel}</span>
              <select
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setDone(null);
                  setRefused(null);
                }}
                className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                <option value="">—</option>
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
                value={tableLabel}
                onChange={(e) => {
                  setTableLabel(e.target.value);
                  setDone(null);
                  setRefused(null);
                }}
                className="mt-2 w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{ background: theme.surface, borderColor: `${theme.gold}66` }}
              >
                <option value="">—</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.label}>
                    {t.label} —{" "}
                    {dict.bulkFreeSeats.replace("{count}", String(freeSeatsOf(t).length))}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {chosenGroup && chosenTable && !fits && (
            <p className="mt-2 text-sm font-semibold text-red-800">
              {dict.partyLimitTitle} —{" "}
              {dict.bulkFreeSeats.replace("{count}", String(freeSeatsOf(chosenTable).length))}
            </p>
          )}
          <button
            type="button"
            onClick={seatGroup}
            disabled={busy || !chosenGroup || !chosenTable || !fits}
            className="mt-3 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            style={{ background: theme.gold, color: "#2A1D13" }}
          >
            {busy ? dict.loading : dict.bulkSeatGroup}
          </button>
          {done && <p className="mt-2 text-sm font-semibold">{done}</p>}
          {refused && <p className="mt-2 text-sm font-semibold text-red-800">{refused}</p>}

          <div className="mt-5 border-t pt-4" style={{ borderColor: `${theme.gold}44` }}>
            <button
              type="button"
              onClick={() => {
                onRefreshSuggestions();
                setShowPlan(true);
              }}
              className="rounded-full border px-4 py-2.5 text-sm font-semibold"
              style={{ borderColor: `${theme.gold}88` }}
            >
              {dict.bulkAutoSeat}
            </button>
            {showPlan && (
              <div className="mt-3">
                <p className="text-sm font-semibold">{dict.bulkReviewPlan}</p>
                {planByTable.length === 0 ? (
                  <p className="mt-2 text-sm opacity-70">{dict.noSuggestions}</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {planByTable.map(([label, list]) => (
                      <li key={label} className="rounded-xl bg-black/5 p-3 text-sm">
                        <span>
                          <strong dir="ltr">{label}</strong> —{" "}
                          {list.map((s) => s.guestName).join(", ")}
                        </span>
                        <button
                          type="button"
                          onClick={() => list.forEach((s) => onApplySuggestion(s))}
                          className="ms-3 rounded-full px-3 py-1.5 text-xs font-bold"
                          style={{ background: theme.gold, color: "#2A1D13" }}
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
