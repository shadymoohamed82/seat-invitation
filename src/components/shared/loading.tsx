"use client";

/**
 * Creative loading — "The night is being set" (R2-5, DESIGN §3).
 * Shared leaf: imports no feature, only React. One identity, tiers:
 *  0 instant (<200 ms): DelayedLoading renders nothing — most
 *    navigations land here and perceived speed is the feature.
 *  1 in-place: PendingHairline — the button keeps its label, a gold
 *    hairline fills beneath it. No label swap, no spinner.
 *  2 page skeleton: shape-true Skeleton blocks in chrome tokens
 *    with one slow champagne sweep (globals.css .skeleton, 1.6 s,
 *    direction follows reading direction), TableConstellation as
 *    the signature, LoadingRegion owning aria-busy + sr-only status.
 *  3 long/unknown: NightProgress — a named step line plus segments
 *    advancing on real milestones only, never a fake percent.
 *    Timeout stays the caller's honest error + retry (ErrorNotice /
 *    InviteErrorScreen), shell preserved.
 * Door mode uses SkeletonRows only: operational, never cinematic,
 * never blocking scanning behind animation.
 * Reduced motion: every animation here is static in globals.css.
 */
import { useEffect, useState, type ReactNode } from "react";

/** Tier 0 threshold: below this, show nothing at all. */
export const LOADING_DELAY_MS = 200;

/** True only once `active` has held for `delayMs` (tier 0 gate). */
export function useDelayedShow(active = true, delayMs = LOADING_DELAY_MS): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!active) {
      setShow(false);
      return;
    }
    const id = window.setTimeout(() => setShow(true), delayMs);
    return () => window.clearTimeout(id);
  }, [active, delayMs]);
  return active && show;
}

/** Tier 0 wrapper: children (the skeleton) appear only after 200 ms. */
export function DelayedLoading({
  active = true,
  delayMs = LOADING_DELAY_MS,
  children,
}: {
  active?: boolean;
  delayMs?: number;
  children: ReactNode;
}) {
  return useDelayedShow(active, delayMs) ? <>{children}</> : null;
}

/**
 * Tier 2 status owner: aria-busy + visually-hidden status text.
 * Visual children are decorative (aria-hidden) so a screen reader
 * hears one named wait, not a pile of empty blocks.
 */
export function LoadingRegion({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Tier 2 shape block. Decorative — LoadingRegion announces. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/**
 * Tier 1 pending hairline. Sits at the foot of its (positioned)
 * button — .btn-shimmer already makes pending buttons relative —
 * and fills in the reading direction. The label never changes.
 */
export function PendingHairline() {
  return <span aria-hidden="true" className="pending-hairline" />;
}

/** Operational skeleton rows (door list, template lists, panels). */
export function SkeletonRows({
  rows = 3,
  label,
  className = "",
}: {
  rows?: number;
  label: string;
  className?: string;
}) {
  return (
    <LoadingRegion label={label} className={className}>
      <ul className="space-y-2">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="skeleton-row chrome-card flex items-center gap-3 p-3">
            <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-2/5 rounded" />
              <Skeleton className="mt-1.5 h-3 w-3/5 rounded" />
            </div>
          </li>
        ))}
      </ul>
    </LoadingRegion>
  );
}

const MAX_DOTS = 120;

/**
 * Tier 2 signature: table dots fade in as tables "are set".
 * Deterministic layout (tables on a grid, seats around each table),
 * capped at 120 dots, CSS transform/opacity only, decorative.
 */
export function TableConstellation({
  tables = 12,
  seatsPerTable = 8,
  className = "",
}: {
  tables?: number;
  seatsPerTable?: number;
  className?: string;
}) {
  const perTable = Math.max(1, Math.min(seatsPerTable, Math.floor(MAX_DOTS / Math.max(1, tables))));
  const tableCount = Math.min(tables, Math.floor(MAX_DOTS / perTable));
  const cols = Math.ceil(Math.sqrt(tableCount * 1.6));
  const rows = Math.ceil(tableCount / cols);
  return (
    <div aria-hidden="true" className={`constellation ${className}`}>
      {Array.from({ length: tableCount }, (_, t) => {
        const cx = ((t % cols) + 0.5) / cols;
        const cy = (Math.floor(t / cols) + 0.5) / rows;
        return Array.from({ length: perTable }, (_, s) => {
          const a = (s / perTable) * Math.PI * 2;
          const x = cx + Math.cos(a) * (0.32 / cols);
          const y = cy + Math.sin(a) * (0.32 / rows);
          return (
            <span
              key={`${t}-${s}`}
              className="constellation-dot"
              style={{
                left: `${x * 100}%`,
                top: `${y * 100}%`,
                animationDelay: `${(t * perTable + s) * 28}ms`,
              }}
            />
          );
        });
      })}
    </div>
  );
}

export type NightStep = { label: string; state: "done" | "current" | "todo" };

/**
 * Tier 3: named step line + night-progress segments. Segments move
 * only when the caller reports a real milestone (done/current/todo
 * from actual state) — there is no percent and no timer here.
 */
export function NightProgress({ steps, className = "" }: { steps: NightStep[]; className?: string }) {
  const current = steps.find((s) => s.state === "current") ?? steps[steps.length - 1];
  return (
    <div className={className}>
      <div className="flex gap-1.5" aria-hidden="true">
        {steps.map((s, i) => (
          <span
            key={i}
            className={`night-segment h-1 flex-1 rounded-full ${
              s.state === "done"
                ? "night-segment-done"
                : s.state === "current"
                  ? "night-segment-current"
                  : "night-segment-todo"
            }`}
          />
        ))}
      </div>
      {current && (
        <p role="status" aria-live="polite" className="chrome-ink-2 mt-2 text-sm font-semibold">
          {current.label}
        </p>
      )}
    </div>
  );
}
