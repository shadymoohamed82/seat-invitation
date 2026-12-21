"use client";
/**
 * Land on an anchor whose element may not exist yet (review
 * defect 2): room settings load lazily — dynamic chunk, then
 * the host GET — so a hash that scrolls once on arrival scrolls
 * to nothing. Retry bounded until the element exists AND is
 * visible (its room is the active one), then scroll once.
 * Fallbacks are tried only after the primary's window closes
 * (e.g. night-pin on a hall-only event → the door field).
 * A newer call on the same channel supersedes; a hash change
 * away from the expected hash cancels — never fight the host.
 */
const MAX_ATTEMPTS = 40;
const RETRY_MS = 100;

// Scroll and focus are separate channels: a names tap sets the
// hash (dashboard scrolls) and asks for focus — neither may
// cancel the other.
const generations = { scroll: 0, focus: 0 };

function visibleElement(id: string): HTMLElement | null {
  const el = document.getElementById(id);
  if (!el || el.getClientRects().length === 0) return null;
  return el;
}

export function scrollToAnchorWhenReady(
  id: string,
  opts: {
    fallbacks?: string[];
    focus?: boolean;
    /** Cancel if the hash moves away from this (e.g. "#settings-name"). */
    expectedHash?: string;
  } = {},
): void {
  const channel = opts.focus ? "focus" : "scroll";
  const generation = ++generations[channel];
  const targets = [id, ...(opts.fallbacks ?? [])];
  let targetIndex = 0;
  let attempts = 0;

  const attempt = () => {
    if (generation !== generations[channel]) return;
    if (opts.expectedHash && window.location.hash !== opts.expectedHash) return;
    const el = visibleElement(targets[targetIndex]);
    if (el) {
      el.scrollIntoView({ block: "start" });
      if (opts.focus) {
        const focusable =
          el.querySelector<HTMLElement>("input, select, textarea, button") ?? el;
        focusable.focus({ preventScroll: true });
      }
      return;
    }
    attempts += 1;
    if (attempts >= MAX_ATTEMPTS) {
      // Primary never rendered (data-gated field): fall back.
      if (targetIndex + 1 < targets.length) {
        targetIndex += 1;
        attempts = 0;
      } else {
        return;
      }
    }
    window.setTimeout(attempt, RETRY_MS);
  };
  requestAnimationFrame(attempt);
}
