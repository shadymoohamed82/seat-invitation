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
import { VerdictLine } from "@/components/shared/room-state";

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
    /* Bento hierarchy (Design29 lane C, inspiration studied never
       copied): spatial room cards, Guests wide as the working
       room, the rest beside it — one accent arrow, confident
       room names, state under the name instead of squeezed
       beside it at 390. Night absent door-off: two cards is the
       complete set, never a ghost third. */
    <nav aria-label={dict.menuLabel} data-room-doors={doors.length}
      className="mt-6 grid gap-3 sm:grid-cols-2">
      {doors.map((door, i) => (
        <Link key={door.id} href={`#${door.anchor}`} data-room-door={door.id}
          className={`chrome-card flex min-h-14 items-center gap-3 p-4 focus-visible:outline focus-visible:outline-2 ${i === 0 ? "sm:col-span-2" : ""}`}>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-tight">{dict[door.labelKey]}</span>
            <span className="chrome-ink-2 mt-1 block text-sm leading-snug">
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
          </span>
          <span aria-hidden
            className="bg-gold-solid flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold rtl:-scale-x-100">›</span>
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
    <VerdictLine dataAttrs={{ "data-phase-line": phase }}>
      {PHASE[phase][lang]}
    </VerdictLine>
  );
}
