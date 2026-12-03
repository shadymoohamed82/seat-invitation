"use client";

/**
 * Print / PDF seating plan + caterer sheet (v2.6 UI, P1-5).
 *
 * Print stylesheet first, no new dependency: one click prints a
 * paper plan the banquet captain can hold — the hall map with guest
 * names per table — and a caterer sheet with meal counts, total
 * covers and dietary notes. The print-only section is hidden on
 * screen; the print stylesheet hides everything else on paper, so
 * the browser's own "Save as PDF" is the PDF.
 */
import { useLang } from "@/components/LanguageProvider";
import { formatEventDateTime, mealDisplayName } from "@/lib/i18n";
import type { Event, GuestView, TableWithSeats, VenueTheme } from "@/lib/types";

export default function PrintSection({
  event,
  guests,
  tables,
  theme,
}: {
  event: Event;
  guests: GuestView[];
  tables: TableWithSeats[];
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const seated = guests.filter((g) => g.seats.length > 0);
  const covers = seated.reduce((n, g) => n + g.seats.length, 0);
  const mealCounts: Record<string, number> = {};
  for (const g of seated) {
    if (g.meal) mealCounts[g.meal] = (mealCounts[g.meal] ?? 0) + g.seats.length;
  }
  const notes = guests.filter(
    (g) =>
      (g.note && g.note.trim()) ||
      (g.answers && Object.values(g.answers).some((a) => a && a.trim())),
  );

  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.printTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.printWhat}</p>
      <button
        type="button"
        onClick={() => window.print()}
        className="mt-3 rounded-full px-4 py-2.5 text-sm font-bold"
        style={{ background: theme.gold, color: "#2A1D13" }}
      >
        {dict.printButton}
      </button>

      {/* The print stylesheet lives here, next to the section it
          governs — no global CSS change, no new dependency. */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #print-plan, #print-plan * { visibility: visible !important; }
          #print-plan { position: absolute; inset: 0; width: 100%; background: #fff !important; color: #000 !important; padding: 16px; }
          #print-plan h1, #print-plan h2 { color: #000 !important; }
          #print-plan table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          #print-plan th, #print-plan td { border: 1px solid #999; padding: 6px 8px; text-align: start; font-size: 13px; }
        }
      `}</style>

      <div id="print-plan" className="hidden print:block" aria-hidden>
        <h1 style={{ fontSize: 22, fontWeight: 700 }}>{event.name}</h1>
        <p style={{ fontSize: 13 }}>
          {formatEventDateTime(new Date(event.date), lang)}
        </p>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
          {dict.printNamesPerTable}
        </h2>
        <table>
          <thead>
            <tr>
              <th>{dict.table}</th>
              <th>{dict.guests}</th>
            </tr>
          </thead>
          <tbody>
            {tables.map((t) => {
              const names = guests
                .filter((g) => g.seats.some((s) => s.tableLabel === t.label))
                .map((g) => g.name);
              return (
                <tr key={t.id}>
                  <td dir="ltr">{t.displayName ?? t.label}</td>
                  <td>{names.length > 0 ? names.join(", ") : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
          {dict.printCatererTitle}
        </h2>
        <p style={{ fontSize: 13 }}>
          {dict.printCovers}: {covers}
        </p>
        <table>
          <thead>
            <tr>
              <th>{dict.mealOptions}</th>
              <th>{dict.printMealCounts}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(mealCounts).map(([meal, count]) => (
              <tr key={meal}>
                <td>
                  {mealDisplayName(event.mealOptions, event.mealOptionsAr, meal, lang)}
                </td>
                <td dir="ltr">{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {notes.length > 0 && (
          <>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 16 }}>
              {dict.printDietary}
            </h2>
            <ul style={{ fontSize: 13 }}>
              {notes.map((g) => (
                <li key={g.id}>
                  <strong>{g.name}</strong>
                  {g.note ? `: ${g.note}` : ""}
                  {g.answers
                    ? Object.entries(g.answers)
                        .filter(([, a]) => a && a.trim())
                        .map(([q, a]) => ` — ${q}: ${a}`)
                        .join("")
                    : ""}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
