"use client";

/**
 * New-event form helpers (row 5, slice 5G): the created-event type,
 * dark-mode reading, and the created host-link pin. Extracted
 * verbatim from useNewEventForm, which re-exports the public names
 * so its API is unchanged.
 */
import { useEffect, useState } from "react";

export interface CreatedEvent {
  eventId: string;
  eventName: string;
  // Slice 6 account authority: null = born owned, no secret issued.
  hostLink: string | null;
  hostSecret: string | null;
  recoveryCode: string;
  // P1-8 (Wave 5): the signed-in account's claim failed — the event
  // is still theirs through the host link, and the panel says so.
  claimFailed: boolean;
}

/**
 * Is the page in dark mode right now? Read from the <html> class, not
 * from next-themes' useTheme().
 *
 * v2.24 (F-A follow-up): the form's useTheme() returned the
 * no-provider fallback (resolvedTheme undefined) while the toggle in
 * the SAME component tree read "dark" — the production bundle carries
 * two full copies of the next-themes module (layout chunk + page
 * chunk), so the two calls bind to two different contexts. The
 * <html> .dark class is what globals.css actually keys on, and
 * next-themes' own blocking script sets it before first paint, so it
 * is the ground truth. A MutationObserver keeps it live when the
 * toggle flips the theme. The duplicated-module root cause (which
 * also affects GeneralLinkForm/SettingsForm's dark branches) is a
 * bundler-level fix, outside this file — flagged to the coordinator.
 */
export function isHtmlDark(doc: Document = document): boolean {
  return doc.documentElement.classList.contains("dark");
}

/**
 * Pin the created host-link card to the top of the viewport.
 *
 * v2.27: the card belongs at 0 <= y < 200 (the harness's bound —
 * the host must save this link without scrolling). Returns true
 * when the card exists, whether or not a scroll was needed, false
 * when it does not exist yet. `doc` is injected so tests can pass
 * a fake document. The scroll is explicit behavior "instant": the
 * page sets scroll-behavior smooth, and an "instant" scroll must
 * never animate — a smooth scroll is exactly what the v2.27 tail
 * is made of.
 */
export function pinCreatedHostLinkCard(
  doc: Pick<Document, "querySelector">,
): boolean {
  const card = doc.querySelector('[data-testid="created-host-link"]');
  if (!card) return false;
  const y = card.getBoundingClientRect().y;
  if (y < 0 || y >= 200) {
    card.scrollIntoView({ behavior: "instant", block: "start" });
  }
  return true;
}

export function useHtmlDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const update = () => setDark(isHtmlDark(document));
    update();
    const observer = new MutationObserver(update);
    observer.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}
