"use client";
/**
 * Night producer cards (Wave 4 Slice 5) — inside the ONE exception
 * inbox, never a second surface. Deterministic verbs only: each
 * card is a real count with the action prepared (review in place,
 * the catering draft, a copyable reminder draft the host sends
 * themselves). Nothing sends, nothing acts without the host tap.
 * × snoozes a kind for a day (this device); silence otherwise.
 * Declutter (Shady 2026-12-13): ONE card at a time — the top verb
 * only, no competing cards, no new dashboard section. Snoozing or
 * resolving it reveals the next; the inbox rows below stay the
 * full list.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import {
  buildProducerCards, type ProducerCard, type ProducerCardKind,
} from "@/lib/shared/night-producer";
import { eventPhase, type CateringSnapshot } from "@/lib/shared/host-calm";
import { cateringDiff, cateringSnapshot } from "@/lib/shared/host-calm";
import { daysToGo } from "@/lib/shared/days-to-go";
import type { GuestView, VenueTheme } from "@/lib/types";

const LABEL: Record<ProducerCardKind, string> = {
  walkin: "producerWalkin",
  unapproved: "producerUnapproved",
  "door-rush": "producerRush",
  "seat-request": "producerSeatRequests",
  "catering-diff": "producerCatering",
  waitlist: "producerWaitlist",
  chase: "producerChase",
  "vip-outside": "producerVip",
};
const VERB: Record<ProducerCardKind, string> = {
  walkin: "producerVerbReview",
  unapproved: "producerVerbReview",
  "door-rush": "producerVerbReview",
  "seat-request": "producerVerbReview",
  "catering-diff": "producerVerbCatering",
  waitlist: "producerVerbReview",
  chase: "producerVerbChase",
  "vip-outside": "producerVerbReview",
};

const SNOOZE_MS = 24 * 3600_000;

function loadSnoozed(eventId: string): Set<ProducerCardKind> {
  try {
    const raw = localStorage.getItem(`producer-snooze:${eventId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    return new Set(
      Object.entries(parsed)
        .filter(([, until]) => until > now)
        .map(([kind]) => kind as ProducerCardKind),
    );
  } catch {
    return new Set();
  }
}

export default function ProducerCards({
  eventId, eventName, eventDate, guests, seatRequests, theme,
  freezeSnapshot, hasSeating,
}: {
  eventId: string;
  eventName: string;
  eventDate: string;
  guests: GuestView[];
  seatRequests: number;
  theme: VenueTheme;
  freezeSnapshot: CateringSnapshot | null;
  hasSeating: boolean;
}) {
  const { dict } = useLang();
  const d = dict as unknown as Record<string, string>;
  const [snoozed, setSnoozed] = useState<Set<ProducerCardKind>>(new Set());
  const [copied, setCopied] = useState(false);
  useEffect(() => { setSnoozed(loadSnoozed(eventId)); }, [eventId]);

  const now = new Date();
  const start = new Date(eventDate).getTime();
  const diff = freezeSnapshot
    ? cateringDiff(freezeSnapshot, cateringSnapshot(guests, hasSeating))
    : [];
  const coversDelta = freezeSnapshot
    ? cateringSnapshot(guests, hasSeating).covers - freezeSnapshot.covers
    : 0;
  const cards = buildProducerCards({
    phase: eventPhase(eventDate, now),
    daysToGo: daysToGo(eventDate),
    minutesSinceStart: Number.isNaN(start) ? null : (now.getTime() - start) / 60_000,
    guests, seatRequests,
    cateringDiffRows: diff.length, cateringCoversDelta: coversDelta,
    now,
  }, snoozed);
  if (cards.length === 0) return null;
  const card = cards[0];

  const snooze = (kind: ProducerCardKind) => {
    const next = new Set(snoozed);
    next.add(kind);
    setSnoozed(next);
    try {
      const raw = localStorage.getItem(`producer-snooze:${eventId}`);
      const parsed = raw ? JSON.parse(raw) as Record<string, number> : {};
      parsed[kind] = Date.now() + SNOOZE_MS;
      localStorage.setItem(`producer-snooze:${eventId}`, JSON.stringify(parsed));
    } catch { /* snooze is a courtesy, never a blocker */ }
  };

  const line = (card: ProducerCard) =>
    d[LABEL[card.kind]]
      .replace("{count}", String(card.count))
      .replace("{outside}", String(card.secondary ?? 0));

  return (
    <div className="mt-3 space-y-2" aria-label={d.producerTitle}>
      <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: theme.gold }}>
        {d.producerTitle}
      </p>
      <div
        className="flex flex-wrap items-center gap-2 rounded-2xl border p-3"
        style={{ borderColor: `${theme.gold}66` }}>
        <p className="min-w-0 flex-1 text-sm font-semibold">{line(card)}</p>
        {card.kind === "chase" && (
          <button type="button"
            className="pill-action shrink-0 rounded-full border px-3 py-1 text-sm font-semibold"
            onClick={() => {
              void navigator.clipboard?.writeText(
                d.producerDraft.replace("{event}", eventName));
              setCopied(true);
            }}>
            {copied ? d.producerCopied : d.producerCopyDraft}
          </button>
        )}
        {card.kind !== "chase" && (
          <a href={card.href}
            className="pill-action shrink-0 rounded-full border px-3 py-1 text-sm font-semibold">
            {d[VERB[card.kind]]}
          </a>
        )}
        <button type="button" aria-label={d.producerSnooze} title={d.producerSnooze}
          className="pill-action shrink-0 rounded-full border px-2 py-1 text-sm chrome-ink-2"
          onClick={() => snooze(card.kind)}>
          ×
        </button>
      </div>
    </div>
  );
}
