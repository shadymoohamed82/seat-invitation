"use client";

/**
 * Sample seat step — the REAL hall twin, loaded only when the
 * guest reaches the seat step. Keeping the demo layout, hall
 * identity and SeatMap behind this dynamic boundary keeps them
 * out of the sample route's first load (bundle budget gate):
 * the invitation step must not pay for the map.
 */
import { useCallback, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { useLang } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { demoLayoutTables } from "@/lib/shared/venue-layout";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";
import type { SeatView } from "@/lib/types";

export default function SampleSeatStep({
  seat,
  seatLabel,
  onPick,
}: {
  seat: string | null;
  seatLabel: string | null;
  onPick: (seat: string | null, seatLabel: string | null) => void;
}) {
  const { dict } = useLang();
  const { resolvedTheme } = useTheme();
  // Real demo hall, a few seats already booked so the legend and
  // states read truthfully; picking is in-memory only.
  const sampleTables = useMemo(() => {
    let n = 0;
    return demoLayoutTables().map((t) => ({
      ...t,
      seats: t.seats.map((sv) => {
        n += 1;
        return n % 7 === 3 ? { ...sv, status: "BOOKED" as const } : sv;
      }),
    }));
  }, []);
  const sampleTheme =
    resolvedTheme === "dark"
      ? HALL_IDENTITIES[0].themeDark
      : HALL_IDENTITIES[0].themeLight;
  // Same 3D hero entry as the guest hall step (HallInviteMoment):
  // the map reports availability, the hero button opens it.
  const [threeD, setThreeD] = useState({
    available: false,
    failed: false,
    mode: "2d" as "2d" | "3d",
  });
  const handleThreeDStatus = useCallback(
    (st: { available: boolean; failed: boolean; mode: "2d" | "3d" }) => {
      setThreeD((prev) =>
        prev.available === st.available &&
        prev.failed === st.failed &&
        prev.mode === st.mode
          ? prev
          : st,
      );
    },
    [],
  );
  const [threeDRequest, setThreeDRequest] = useState(0);

  return (
    <div className="-mx-2">
      <p className="chrome-ink-2 text-sm leading-relaxed">
        {dict.samplePreviewSeatWhat}
      </p>
      <div className="mt-4" data-sample-seat-map>
        <SeatMap
          tables={sampleTables}
          theme={sampleTheme}
          open3DSignal={threeDRequest}
          onThreeDStatus={handleThreeDStatus}
          mySeatIds={seat ? new Set([seat]) : new Set<string>()}
          onSeatClick={(sv: SeatView) => {
            if (sv.status !== "FREE" && sv.id !== seat) return;
            if (sv.id === seat) onPick(null, null);
            else {
              const table = sampleTables.find((t) => t.id === sv.tableId);
              onPick(sv.id, table ? `${table.label} · ${sv.label}` : sv.label);
            }
          }}
        />
      </div>
      {threeD.available && threeD.mode === "2d" && (
        <button
          type="button"
          onClick={() => setThreeDRequest((n) => n + 1)}
          className="mx-auto mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl border-2 px-4 py-2"
          style={{ borderColor: `${sampleTheme.gold}aa`, color: sampleTheme.ink }}
        >
          <span className="text-center leading-tight">
            <span className="block text-[15px] font-bold">{dict.view3D}</span>
            <span className="block text-[11px] opacity-70">
              {dict.view3DHeroSub}
            </span>
          </span>
        </button>
      )}
      {seatLabel && (
        <p className="mt-3 text-sm font-bold" aria-live="polite">
          {dict.hallYourSeat.replace("{table}", seatLabel.split(" · ")[0])}
        </p>
      )}
    </div>
  );
}
