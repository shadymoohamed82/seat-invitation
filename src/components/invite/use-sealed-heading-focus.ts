"use client";

/**
 * Sealed-card focus, shared by both ceremonies (wedding +
 * occasion): the tap that opens the sealed card unmounts the
 * seal button, which would drop keyboard/SR focus to <body>.
 * The tap arms focus; when the opened hero mounts, focus lands
 * on its heading (tabIndex -1, preventScroll — the names are
 * where the seal was, no visual jump). Return visits and editor
 * previews open without a tap, never arm it, and never steal
 * focus. One hook, not a copy per ceremony.
 */
import { useEffect, useRef } from "react";

export function useSealedHeadingFocus(state: "closed" | "opening" | "open") {
  const headingRef = useRef<HTMLElement | null>(null);
  const armed = useRef(false);
  useEffect(() => {
    if (state !== "open" || !armed.current) return;
    armed.current = false;
    headingRef.current?.focus({ preventScroll: true });
  }, [state]);
  return {
    headingRef,
    /** Call from the seal tap (the open() handler) only. */
    armHeadingFocus: () => {
      armed.current = true;
    },
  };
}
