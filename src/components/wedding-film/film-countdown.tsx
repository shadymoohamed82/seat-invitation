"use client";

/**
 * Film countdown — extracted verbatim from WeddingFilmSection
 * (Design44 file-size assembly; same pattern as film-ornaments).
 * WeddingFilmSection re-exports FilmCountdown +
 * countdownTickDelayMs, so every consumer import is unchanged.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { formatDaysToGo } from "@/lib/i18n-client";
import TickNumber from "@/components/invite/motion/TickNumber";
import { eyebrowGold, type VenueTheme } from "@/lib/types";
import { countdownParts } from "./film-sections";

/** ms to next displayed-minute flip (event start in final minute); null
 *  once begun/invalid. No seconds shown — a 1 s tick was 59 wasted renders/min. */
export function countdownTickDelayMs(eventDate: string, nowMs: number): number | null {
  const diff = Date.parse(eventDate) - nowMs;
  return Number.isFinite(diff) && diff > 0 ? (diff % 60_000) + 1 : null;
}
export function FilmCountdown({ eventDate, theme }: { eventDate: string; theme: VenueTheme }) {
  const { dict, lang } = useLang();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      setNow(new Date());
      const delay = countdownTickDelayMs(eventDate, Date.now());
      if (delay !== null && !document.hidden) timer = setTimeout(tick, delay);
    };
    const onVisibility = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) tick(); // back in view: fresh minute, never stale
    };
    tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [eventDate]);
  const parts = countdownParts(eventDate, now);
  if (!parts) return null;
  const units = [{ value: parts.days, label: dict.filmCountdownDays },
    { value: parts.hours, label: dict.filmCountdownHours },
    { value: parts.minutes, label: dict.filmCountdownMinutes }, // calm: no seconds
  ];
  return (
    <div className="mt-10 flex items-start justify-center gap-7" role="timer" aria-label={formatDaysToGo(parts.days, lang)}>
      {units.map((u) => (
        <span key={u.label} className="flex min-w-12 flex-col items-center">
          <span className="text-4xl font-light tabular-nums leading-none">
            <TickNumber text={u.value.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", { minimumIntegerDigits: 2, useGrouping: false })} />
          </span>
          <span className="eyebrow mt-2" style={{ color: eyebrowGold(theme) }}>{u.label}</span>
        </span>
      ))}
    </div>
  );
}
