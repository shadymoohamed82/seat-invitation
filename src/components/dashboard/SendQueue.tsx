"use client";
/**
 * HN1 send queue — replaces the flat "still waiting" list.
 * ONLY pending guests (sendQueue leaf: INVITED + approved + real);
 * confirmed/declined guests can never appear, so the host can never
 * nag someone who already replied. Every action is a wa.me link the
 * host taps and sends themselves — nothing is ever sent automatically.
 * "Link opened" is labelled honestly: opened, not read. Host-only.
 *
 * Design40 S2: no serif card and no bare queue count (the Guests
 * summary owns reply counts, with units). This is a hairline row
 * section under the one list; empty is one calm line, and the
 * chase-state filters exist only when somebody can be chased.
 * Rows, wa.me links and approve/remind handlers are unchanged —
 * the waiting-approval approve rows stay until the Home inbox can
 * deep-link the list's needs-approval chip instead of #non-responders.
 */
import { whatsappDigits } from "@/lib/shared/input-normalize";
import { useMemo, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import SampleBadge from "@/components/SampleBadge";
import { formatEventDate, formatEventTime } from "@/lib/i18n-client";
import { awaitingReply, chaseState, isWaitingApproval, queueEmptyReason, type ChaseState } from "@/lib/shared/host-needs";
import type { Event, GuestView, VenueTheme } from "@/lib/types";

export default function SendQueue({ event, guests, reminded, onApprove, onRemind, onInviteSent, theme, hasSeating = true }: {
  event: Event; guests: GuestView[]; reminded: Set<string>;
  onApprove: (id: string) => void; onRemind: (id: string) => void;
  onInviteSent: (id: string) => void; theme: VenueTheme;
  /** False for seatless shapes: WhatsApp words never promise a seat. */
  hasSeating?: boolean;
}) {
  const { dict, lang } = useLang();
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const [filter, setFilter] = useState<ChaseState | "all">("all");
  const [showAll, setShowAll] = useState(false);
  // One awaiting truth: queue + waiting-approval + sample-awaiting
  // partition every INVITED guest, so this section can never claim
  // "everyone has replied" beside a non-zero awaiting count.
  const awaiting = useMemo(() => awaitingReply(guests), [guests]);
  const queue = awaiting.chaseable;
  // Approval rows are every waiting guest (INVITED or CONFIRMED
  // unapproved — the one predicate), so the Home/inbox deep link
  // to #non-responders always lands on the Approve it promised.
  const waitingApproval = guests.filter(isWaitingApproval);
  const sampleAwaiting = awaiting.sampleAwaiting.length;
  const filtered = filter === "all" ? queue : queue.filter((g) => chaseState(g) === filter);
  const shown = showAll ? filtered : filtered.slice(0, 20);
  const dateText = formatEventDate(new Date(event.date), lang);
  const emptyReason = queueEmptyReason({ totalGuests: guests.length, queue: queue.length, filtered: filtered.length, sampleAwaiting, waitingApproval: waitingApproval.length });
  const emptyText = emptyReason === "no-guests" ? dict.noGuestsWaiting
    : emptyReason === "samples-only" ? dict.hnQueueSamplesOnly.replace("{n}", String(sampleAwaiting))
    : emptyReason === "filter-empty" ? dict.hnQueueFilterEmpty
    : dict.allReplied;

  function waUrl(g: GuestView, invite: boolean): string {
    const msg = (invite
      ? (hasSeating ? dict.inviteMessage : dict.inviteMessageSeatless)
      : (hasSeating ? dict.reminderMessage : dict.reminderMessageSeatless))
      .replace("{name}", g.name).replace("{event}", event.name)
      .replace("{date}", dateText)
      .replace("{time}", formatEventTime(new Date(event.date), lang))
      .replace("{link}", `${origin}/invite/${g.token}`);
    const digits = whatsappDigits(g.phone) ?? "";
    return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }
  const chip = (g: GuestView) => {
    const s = chaseState(g);
    const label = s === "not-sent" ? dict.hnNotSent : s === "sent" ? dict.hnSent
      : s === "opened" ? dict.hnOpened
      : dict.hnRemindedTimes.replace("{n}", String(Math.max(g.reminderCount, 1)));
    return <span className="ms-2 rounded-full border px-2 py-0.5 text-xs"
      style={{ borderColor: `${theme.gold}66`, background: `${theme.gold}22` }}>{label}</span>;
  };
  const filters: { id: ChaseState | "all"; label: string }[] = [
    { id: "all", label: dict.hnFilterAll }, { id: "not-sent", label: dict.hnNotSent },
    { id: "opened", label: dict.hnOpened }, { id: "reminded", label: dict.hnRemindedTimes.replace("{n}", "") },
  ];
  const hasRows = queue.length > 0 || waitingApproval.length > 0;
  return (
    <section id="non-responders" className="mt-6 border-t pt-4" style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}>
      {hasRows ? (
        <>
      <h2 className="text-base font-bold">{dict.hnQueueTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.hnQueueWhat} {dict.hnOpenedNote}</p>
      {sampleAwaiting > 0 && queue.length > 0 && (
        <p className="mt-1 text-sm chrome-ink-2">{dict.hnQueueSamplesNote.replace("{n}", String(sampleAwaiting))}</p>
      )}
        </>
      ) : (
        <p className="text-sm chrome-ink-2">{emptyText}</p>
      )}
      {queue.length > 0 && (
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={dict.hnQueueTitle}>
        {filters.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
            className="pill-action rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={filter === f.id ? { background: theme.gold, color: "var(--ink-on-gold)", borderColor: theme.gold }
              : { borderColor: `${theme.gold}88` }}>{f.label.trim()}</button>
        ))}
      </div>
      )}
      {(filtered.length > 0 || waitingApproval.length > 0) && (
        <>
        {filtered.length === 0 && queue.length > 0 && (
          <p className="mt-3 text-sm chrome-ink-2">{dict.hnQueueFilterEmpty}</p>
        )}
        <ul className="mt-3 space-y-2">
          {waitingApproval.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
              <span className="min-w-0"><strong className="break-words">{g.name}</strong>
                <span className="ms-2 rounded-full border px-2 py-0.5 text-xs"
                  style={{ background: `${theme.gold}33`, borderColor: `${theme.gold}66` }}>{dict.fromGeneralLink}</span></span>
              <button type="button" onClick={() => onApprove(g.id)}
                className="pill-action rounded-full px-3 py-1.5 text-xs font-bold"
                style={{ background: theme.gold, color: "var(--ink-on-gold)" }}>{dict.approve}</button>
            </li>
          ))}
          {shown.map((g) => {
            const notSent = chaseState(g) === "not-sent";
            return (
              <li key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-[color-mix(in_srgb,var(--chrome-ink)_5%,transparent)] p-3 text-sm">
                <span className="min-w-0"><strong className="break-words">{g.name}</strong>{g.isSample && <SampleBadge />}{chip(g)}</span>
                <a href={waUrl(g, notSent)} target="_blank" rel="noreferrer"
                  onClick={() => (notSent ? onInviteSent(g.id) : onRemind(g.id))}
                  className="pill-action shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold"
                  style={{ borderColor: `${theme.gold}88` }}>
                  {notSent ? dict.hnSendInvite : reminded.has(g.id) ? dict.remindOpened : dict.remind}<span className="sr-only"> {dict.opensWhatsApp}</span>
                </a>
              </li>
            );
          })}
        </ul>
        </>
      )}
      {filtered.length > 20 && (
        <div className="mt-3 flex items-center justify-between gap-3 text-sm">
          <p className="chrome-ink-2">{dict.showingOf.replace("{shown}", String(shown.length)).replace("{total}", String(filtered.length))}</p>
          <button type="button" onClick={() => setShowAll((v) => !v)}
            className="pill-action shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: `${theme.gold}88` }}>{showAll ? dict.showLess : dict.showAll}</button>
        </div>
      )}
    </section>
  );
}
