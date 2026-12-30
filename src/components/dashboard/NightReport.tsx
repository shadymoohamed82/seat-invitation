"use client";
/**
 * HN3 night report — the morning after, one page: invited / confirmed
 * / arrived / did-not-show (named) / declined / never replied, meals
 * as served (arrived only), busiest arrival hour. Copyable summary
 * for the boss; no-show follow-up is a wa.me link the host taps and
 * sends themselves — nothing is ever sent automatically.
 */
import { formatPartyPeople } from "@/lib/i18n-party";
import { whatsappDigits } from "@/lib/shared/input-normalize";
import { useMemo, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { copyTextHonestly } from "@/components/ui";
import { nightReport } from "@/lib/shared/host-needs";
import { eventPhase } from "@/lib/shared/host-calm";
import type { Event, GuestView, VenueTheme } from "@/lib/types";

export default function NightReport({ event, guests, theme }: {
  event: Event; guests: GuestView[]; theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const r = useMemo(() => nightReport(guests), [guests]);
  const after = eventPhase(event.date, new Date()) === "after";
  if (!after && r.arrived === 0) return null;
  const rows: [string, number][] = [
    [dict.hnInvited, r.invited], [dict.hnConfirmed, r.confirmed],
    [dict.hnArrived, r.arrived], [dict.hnNoShow, r.noShows.length],
    [dict.hnDeclined, r.declined], [dict.hnNoReply, r.noReply],
  ];
  const summary = [
    `${event.name} — ${dict.hnReportTitle}`,
    ...rows.map(([k, v]) => `${k}: ${formatPartyPeople(v, lang)}`),
    ...(r.mealsServed.length ? [`${dict.hnMealsServed}: ${r.mealsServed.map((m) => `${m.meal} ×${m.count}`).join(", ")}`] : []),
    ...(r.noShows.length ? [`${dict.hnNoShow}: ${r.noShows.map((g) => g.name).join(", ")}`] : []),
  ].join("\n");
  return (
    <section id="night-report" className="card-admin mt-6 p-4">
      <h2 className="font-serif text-2xl font-semibold">{dict.hnReportTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.hnReportWhat}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3">
            <dt className="text-xs chrome-ink-2">{k}</dt>
            <dd className="font-sans text-2xl font-bold tabular-nums">{v} <span className="text-sm font-semibold chrome-ink-2">{dict.hnCountUnit}</span></dd>
          </div>
        ))}
      </dl>
      {r.mealsServed.length > 0 && (
        <p className="mt-3 text-sm"><strong>{dict.hnMealsServed}:</strong>{" "}
          {r.mealsServed.map((m) => `${m.meal} ×${m.count}`).join(" · ")}</p>
      )}
      {r.peakHour !== null && (
        <p className="mt-1 text-sm"><strong>{dict.hnPeakHour}:</strong>{" "}
          <span className="font-sans tabular-nums">{String(r.peakHour).padStart(2, "0")}:00</span></p>
      )}
      <button type="button" aria-live="polite"
        onClick={() => { void copyTextHonestly(summary).then((ok) => setCopyState(ok ? "copied" : "failed")); }}
        className="mt-4 inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold"
        style={{ background: theme.gold, color: "var(--ink-on-gold)" }}>
        {copyState === "copied" ? dict.hnCopied
          : copyState === "failed" ? dict.copyFailed : dict.hnCopyReport}
      </button>
      <h3 className="mt-5 font-serif text-lg font-semibold">{dict.hnNoShow} — {formatPartyPeople(r.noShows.length, lang)}</h3>
      {r.noShows.length === 0 ? <p className="mt-1 text-sm chrome-ink-2">{dict.hnNoShowsNone}</p> : (
        <ul className="mt-2 space-y-2">
          {r.noShows.map((g) => {
            const digits = whatsappDigits(g.phone) ?? "";
            const href = digits ? `https://wa.me/${digits}` : "https://wa.me/";
            return (
              <li key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
                <strong className="min-w-0 break-words">{g.name}</strong>
                <a href={href} target="_blank" rel="noreferrer"
                  className="pill-action shrink-0 rounded-full border px-4 py-2 text-sm font-semibold"
                  style={{ borderColor: `${theme.gold}88` }}>{dict.hnFollowUp}<span className="sr-only"> {dict.opensWhatsApp}</span></a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
