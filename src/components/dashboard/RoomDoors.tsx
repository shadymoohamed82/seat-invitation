"use client";
/**
 * Room status rows (P3; Design40 S1) — Guests · Invitation ·
 * Night (Night only when the door is on; two rows is complete,
 * never a ghost). Each row carries that room's true STATE (link
 * mode, meals, door team), never a count the fact line or
 * Needs-you already said. The bottom bar is thumbs; these rows
 * are the occasion at a glance.
 */
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import {
  visiblePlaces, type DashboardPlaceId, type PlaceCaps,
} from "./dashboardPlaces";

export default function RoomDoors({
  caps,
  status = {},
}: {
  caps: PlaceCaps;
  /** Per-room state line from the composer (e.g. link mode).
   * Rooms without one keep their capability-true description. */
  status?: Partial<Record<DashboardPlaceId, string>>;
}) {
  const { dict, lang } = useLang();
  const doors = visiblePlaces(caps).filter((p) => p.id !== "home");
  return (
    <nav aria-label={dict.menuLabel} data-room-doors={doors.length}
      className="mt-6 divide-y" style={{ borderColor: "var(--gold-hairline)" }}>
      {doors.map((door) => (
        <Link key={door.id} href={`#${door.anchor}`} data-room-door={door.id}
          className="flex min-h-14 items-center gap-3 py-3 focus-visible:outline focus-visible:outline-2">
          <span className="text-base font-bold">{dict[door.labelKey]}</span>
          <span className="chrome-ink-2 min-w-0 flex-1 text-sm leading-snug">
            {status[door.id] ?? (
              /* Name the operational strength inside, capability-true:
                 meals only when meals exist; Night is door + team. */
              door.id === "guests" && caps.hasMeals
                ? lang === "ar" ? "الردود والوجبات — مين جاي وهياكل إيه." : "Replies and meals — who is coming, what they eat."
                : door.id === "night"
                  ? lang === "ar" ? "استقبال الضيوف عند الباب وفريقكم، جاهزين قبل ما تفتحوا." : "Door check-in and your door team, ready before doors."
                  : lang === "ar" ? door.purposeAr : door.purposeEn
            )}
          </span>
          <span aria-hidden className="chrome-ink-2 rtl:-scale-x-100">›</span>
        </Link>
      ))}
    </nav>
  );
}

const PHASE = {
  before: { en: "Coming together.", ar: "كل حاجة بتتجهز." },
  during: { en: "It's happening now.", ar: "المناسبة شغالة دلوقتي." },
  after: { en: "Done — thank you.", ar: "خلصت — شكرًا لكم." },
} as const;

/**
 * Phase verdict: where the occasion stands, in one human line.
 * Home's verdict when the counts earn no headline — persona-
 * neutral (a conference and a wedding both "come together").
 */
export function PhaseLine({ phase }: { phase: "before" | "during" | "after" }) {
  const { lang } = useLang();
  return (
    <p data-phase-line={phase} className="mt-1 text-[20px] font-semibold leading-snug">
      {PHASE[phase][lang]}
    </p>
  );
}
