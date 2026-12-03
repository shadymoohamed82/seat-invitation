"use client";

/**
 * Access requests (v2.6 UI, P0-4).
 *
 * A guest's structured access request is a flag, never a note buried
 * in free text: the dashboard shows who asked, what they asked for,
 * and which table they sit at — so the host sees it without opening
 * every guest's note. The map marks step-free tables (SeatMap), and
 * suggestions seat these guests there first (server-side).
 */
import { useLang } from "@/components/LanguageProvider";
import type { GuestView, VenueTheme } from "@/lib/types";

export default function AccessRequests({
  guests,
  theme,
}: {
  guests: GuestView[];
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  const requested = guests.filter((g) => g.accessRequest);
  return (
    <section
      id="access-requests"
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.accessRequestsTitle}</h2>
      {requested.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">{dict.noAccessRequests}</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {requested.map((g) => (
            <li key={g.id} className="rounded-xl bg-black/5 p-3">
              <strong>{g.name}</strong> —{" "}
              {g.accessRequest === "step-free" ? dict.accessStepFree : dict.accessEntrance}
              {g.seats.length > 0 && (
                <span className="opacity-70">
                  {" · "}
                  <span dir="ltr">
                    {g.seats.map((s) => `${s.tableLabel} · ${s.seatLabel}`).join(", ")}
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
