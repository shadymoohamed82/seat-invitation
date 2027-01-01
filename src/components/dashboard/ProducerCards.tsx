"use client";
/**
 * Night producer suggestion (Wave 4 Slice 5; Design40 S1 merge) —
 * at most ONE row inside the one Needs-you list, never a card and
 * never a second surface. A producer kind already shown as an
 * exception row is suppressed (coveredKinds) so no count repeats;
 * only what the exception rows cannot say (catering diff, door
 * rush, VIP still outside, the timely chase draft) earns the row.
 * Deterministic verbs only; nothing sends, nothing acts without
 * the host tap. × snoozes a kind for a day (this device).
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { copyTextHonestly } from "@/components/ui";
import {
  buildProducerCards, type ProducerCard, type ProducerCardKind,
} from "@/lib/shared/night-producer";
import { eventPhase, type CateringSnapshot } from "@/lib/shared/host-calm";
import { cateringDiff, cateringSnapshot } from "@/lib/shared/host-calm";
import { daysToGo } from "@/lib/shared/days-to-go";
import type { GuestView } from "@/lib/types";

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
/** Singular at 1 for kinds whose plural label carries {count}. */
const LABEL_ONE: Partial<Record<ProducerCardKind, string>> = {
  walkin: "needsWalkinOne",
  unapproved: "needsApprovalsOne",
  "seat-request": "needsSeatRequestOne",
  waitlist: "needsWaitlistOne",
  chase: "producerChaseOne",
  "vip-outside": "producerVipOne",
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

export interface ProducerInput {
  eventId: string;
  eventName: string;
  eventDate: string;
  guests: GuestView[];
  seatRequests: number;
  freezeSnapshot: CateringSnapshot | null;
  hasSeating: boolean;
  /** Producer kinds already visible as exception rows — suppressed
   * so the same people are never counted twice in one list. */
  coveredKinds?: ProducerCardKind[];
}

export interface ProducerSuggestion {
  card: ProducerCard | null;
  line: string;
  copyState: "idle" | "copied" | "failed";
  copyDraft: () => void;
  snooze: () => void;
}

/** The one producer suggestion, or null. The caller (ExceptionInbox)
 * owns the row cap, so selection lives in a hook it can count. */
export function useProducerCard(input: ProducerInput): ProducerSuggestion {
  const { dict } = useLang();
  const d = dict as unknown as Record<string, string>;
  const [snoozed, setSnoozed] = useState<Set<ProducerCardKind>>(new Set());
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => { setSnoozed(loadSnoozed(input.eventId)); }, [input.eventId]);

  const now = new Date();
  const start = new Date(input.eventDate).getTime();
  const diff = input.freezeSnapshot
    ? cateringDiff(input.freezeSnapshot, cateringSnapshot(input.guests, input.hasSeating))
    : [];
  const coversDelta = input.freezeSnapshot
    ? cateringSnapshot(input.guests, input.hasSeating).covers - input.freezeSnapshot.covers
    : 0;
  const covered = new Set(input.coveredKinds ?? []);
  const cards = buildProducerCards({
    phase: eventPhase(input.eventDate, now),
    daysToGo: daysToGo(input.eventDate),
    minutesSinceStart: Number.isNaN(start) ? null : (now.getTime() - start) / 60_000,
    guests: input.guests, seatRequests: input.seatRequests,
    cateringDiffRows: diff.length, cateringCoversDelta: coversDelta,
    now,
  }, snoozed).filter((c) => !covered.has(c.kind));
  const card = cards[0] ?? null;

  const snooze = () => {
    if (!card) return;
    const next = new Set(snoozed);
    next.add(card.kind);
    setSnoozed(next);
    try {
      const raw = localStorage.getItem(`producer-snooze:${input.eventId}`);
      const parsed = raw ? JSON.parse(raw) as Record<string, number> : {};
      parsed[card.kind] = Date.now() + SNOOZE_MS;
      localStorage.setItem(`producer-snooze:${input.eventId}`, JSON.stringify(parsed));
    } catch { /* snooze is a courtesy, never a blocker */ }
  };

  return {
    card,
    line: card
      ? card.count === 1 && LABEL_ONE[card.kind]
        ? d[LABEL_ONE[card.kind]!]
        : d[LABEL[card.kind]]
            .replace("{count}", String(card.count))
            .replace("{outside}", String(card.secondary ?? 0))
      : "",
    copyState,
    copyDraft: () => {
      void copyTextHonestly(
        d.producerDraft.replace("{event}", input.eventName))
        .then((ok) => setCopyState(ok ? "copied" : "failed"));
    },
    snooze,
  };
}

/** The suggestion as one Needs-you row: sentence, verb, snooze. */
export function ProducerRow({ producer }: { producer: ProducerSuggestion }) {
  const { dict } = useLang();
  const d = dict as unknown as Record<string, string>;
  const { card } = producer;
  if (!card) return null;
  return (
    <li data-needs-row="producer" className="flex min-h-11 flex-wrap items-center gap-2 py-1">
      <span className="min-w-0 flex-1 text-sm font-semibold">{producer.line}</span>
      {card.kind === "chase" ? (
        <button type="button" aria-live="polite"
          className="btn-secondary shrink-0 rounded-full border px-3 py-1 text-sm font-semibold"
          onClick={producer.copyDraft}>
          {producer.copyState === "copied" ? d.producerCopied
            : producer.copyState === "failed" ? d.copyFailed : d.producerCopyDraft}
        </button>
      ) : (
        <a href={card.href}
          className="btn-secondary shrink-0 rounded-full border px-3 py-1 text-sm font-semibold">
          {d[VERB[card.kind]]}
        </a>
      )}
      <button type="button" aria-label={d.producerSnooze} title={d.producerSnooze}
        className="btn-secondary min-h-11 min-w-11 shrink-0 rounded-full border px-2 py-1 text-sm chrome-ink-2"
        onClick={producer.snooze}>
        ×
      </button>
    </li>
  );
}

export default function ProducerCards(props: ProducerInput) {
  const producer = useProducerCard(props);
  if (!producer.card) return null;
  return (
    <ul aria-label={producer.line}>
      <ProducerRow producer={producer} />
    </ul>
  );
}
