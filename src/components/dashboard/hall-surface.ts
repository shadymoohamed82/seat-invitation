"use client";

/**
 * Design42 S5 — the focused hall/seating surface state.
 *
 * Occasion Home carries ONE hall status row (HallMapSection);
 * tap 1 opens the surface (map leads), tap 2 opens one of the
 * five seating tools (SeatingSections) — one tool open at a
 * time, never five stacked cards in Home's scroll. Dashboard
 * mounts the two siblings separately and is not this slice's
 * file, so the shared state lives here as a tiny external
 * store; the pure transitions below are the tested contract.
 *
 * State is per occasion: navigating to another event starts
 * closed. Deep links (#vip from a Needs-you row, #swap,
 * #place-hall) open the surface at the right tool so an anchor
 * never lands on a collapsed row.
 */
import { useSyncExternalStore } from "react";

export const HALL_TOOLS = ["vip", "suggestions", "rules", "bulk", "swap"] as const;
export type HallToolId = (typeof HALL_TOOLS)[number];

export interface HallSurfaceState {
  eventId: string;
  open: boolean;
  tool: HallToolId | null;
}

export type HallSurfaceAction =
  | { type: "toggle-hall"; eventId: string }
  | { type: "toggle-tool"; eventId: string; tool: HallToolId }
  | { type: "open"; eventId: string; tool?: HallToolId | null };

/** Pure transition — the one-open law lives here, nowhere else. */
export function nextHallSurface(
  state: HallSurfaceState,
  action: HallSurfaceAction,
): HallSurfaceState {
  // Another occasion never inherits this one's open surface.
  const base: HallSurfaceState =
    state.eventId === action.eventId
      ? state
      : { eventId: action.eventId, open: false, tool: null };
  switch (action.type) {
    case "toggle-hall":
      return base.open
        ? { eventId: base.eventId, open: false, tool: null }
        : { eventId: base.eventId, open: true, tool: null };
    case "toggle-tool":
      // Opening a tool opens the hall with it (the map is the
      // surface the tool acts on); re-tapping closes the tool.
      return {
        eventId: base.eventId,
        open: true,
        tool: base.open && base.tool === action.tool ? null : action.tool,
      };
    case "open":
      return {
        eventId: base.eventId,
        open: true,
        tool: action.tool === undefined ? base.tool : action.tool,
      };
  }
}

/** Legacy/deep-link hashes that land inside the hall surface. */
export function hallSurfaceForHash(
  hash: string,
  eventId: string,
): HallSurfaceState | null {
  if (hash === "#vip") return { eventId, open: true, tool: "vip" };
  if (hash === "#swap") return { eventId, open: true, tool: "swap" };
  if (hash === "#place-hall") return { eventId, open: true, tool: null };
  return null;
}

/* --- tiny external store (two sibling mounts, one truth) --- */

let current: HallSurfaceState = { eventId: "", open: false, tool: null };
const listeners = new Set<() => void>();

function dispatch(action: HallSurfaceAction): void {
  const next = nextHallSurface(current, action);
  if (
    next.eventId === current.eventId &&
    next.open === current.open &&
    next.tool === current.tool
  ) {
    return;
  }
  current = next;
  for (const listener of listeners) listener();
}

export function toggleHall(eventId: string): void {
  dispatch({ type: "toggle-hall", eventId });
}

export function toggleHallTool(eventId: string, tool: HallToolId): void {
  dispatch({ type: "toggle-tool", eventId, tool });
}

/** Open (never toggle shut) — deep links and the VIP tap flow. */
export function openHall(eventId: string, tool?: HallToolId | null): void {
  dispatch({ type: "open", eventId, tool });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const CLOSED: HallSurfaceState = { eventId: "", open: false, tool: null };

/** This occasion's surface; another occasion's state reads closed. */
export function useHallSurface(eventId: string): HallSurfaceState {
  const state = useSyncExternalStore(subscribe, () => current, () => CLOSED);
  return state.eventId === eventId
    ? state
    : { eventId, open: false, tool: null };
}
