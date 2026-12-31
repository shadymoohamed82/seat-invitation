"use client";

import { useEffect, useRef, useState } from "react";

/**
 * L-06 (full-team round, Phase 2) + D11 (market readiness): the hero
 * table/seat numbers count up to their confirmed value over 600 ms
 * when the entry card arrives — a settle, not a fabrication.
 *
 * D11 gates the count-up on the real seat being LOADED: the count
 * runs ONLY on the empty → seat transition (the card first rendered
 * with no seat, then the seat arrived). A card that mounts WITH its
 * seat already known — the normal confirm flow, where InviteFlow
 * passes the booked seat straight in — renders the number statically
 * from the first paint: counting 00→06 there flashed "TABLE T-00 /
 * SEAT 0" for 600 ms after every confirm, a wrong seat on the
 * guest's own card. A seat-to-seat change (the change-seat flow)
 * also renders statically — counting through 00 would flash a
 * wrong seat again. Reduced-motion renders statically, as before.
 */
export function CountUp({ text }: { text: string }) {
  const match = text.match(/^(.*?)(\d+)(.*)$/);
  const target = match ? Number(match[2]) : null;
  const [shown, setShown] = useState<number | null>(target);
  // Was a real seat ever present? True from the first render that
  // carries one — so a mount WITH the seat never counts, and only
  // the empty → seat transition does.
  const hadSeatRef = useRef(target !== null);
  useEffect(() => {
    if (target === null) return;
    if (hadSeatRef.current) {
      // Already had a seat (mounted with it, or changed seats):
      // show the real number, never count through 00.
      setShown(target);
      return;
    }
    hadSeatRef.current = true;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // 12 steps × 50 ms = 600 ms, the L-06 arrival — only now, when
    // the seat has just loaded onto a card that had none.
    const steps = 12;
    let step = 0;
    setShown(0);
    const id = window.setInterval(() => {
      step += 1;
      if (step >= steps) {
        window.clearInterval(id);
        setShown(target);
        return;
      }
      setShown(Math.round((target * step) / steps));
    }, 50);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  if (!match || target === null || shown === null) return <>{text}</>;
  const digits = String(shown).padStart(match[2].length, "0");
  // One string child, never three — adjacent fragment children make
  // renderToString emit <!-- --> separators ("T-<!-- -->01"), which
  // breaks indexOf checks on the card HTML and reads oddly in
  // copied text. A single string renders as one text node.
  return <>{`${match[1]}${digits}${match[3]}`}</>;
}

