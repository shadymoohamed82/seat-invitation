/**
 * Organizer/studio state primitives (Design29 lane C) — the ONE
 * verdict line, fact line, notice box and field treatment every
 * room and the studio share, replacing the copies each surface
 * had grown (verdict 20px ×5, notice box ×6, raw bg-white fields
 * with a hex fallback, opacity-faded helper text under AA).
 *
 * Server-safe leaf: no hooks, no dictionary, no copy — callers
 * pass already-localized words, so EN/AR purity cannot break.
 * Colours are existing chrome tokens only (measured pairs in
 * DESIGN.md: ink-2 6.57:1, danger 6.07:1, success 5.98:1 on
 * paper; dark pairs higher) — no new token, no new CSS layer.
 * Waheed: the verdict is the room's one distinct element
 * (confident 22px, everything else steps back); the notice sits
 * at the point of action with one accent edge, never a second
 * shouting surface.
 */
import type { ReactNode } from "react";

/** The room's one verdict line — replaces the purpose line. */
export function VerdictLine({
  children,
  dataAttrs,
}: {
  children: ReactNode;
  /** e.g. { "data-night-verdict": true, "data-night-state": state } */
  dataAttrs?: Record<string, string | boolean>;
}) {
  return (
    <p {...dataAttrs} className="mt-1 text-[22px] font-semibold leading-snug">
      {children}
    </p>
  );
}

/** The one fact line under a verdict: unit-carrying, quiet. */
export function FactLine({ children }: { children: ReactNode }) {
  return (
    <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{children}</p>
  );
}

const NOTICE_EDGE = {
  danger: "var(--chrome-danger)",
  success: "var(--chrome-success)",
  accent: "var(--chrome-accent-solid)",
} as const;

/**
 * Error/success at the point of action: one card, one accent
 * edge in the tone's token, words + the real next step inside.
 * role="alert" for danger, "status" otherwise — a screen reader
 * hears the outcome where the tap happened.
 */
export function StateNotice({
  tone,
  className = "",
  children,
}: {
  tone: keyof typeof NOTICE_EDGE;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      data-state-notice={tone}
      className={`core-enter chrome-card border-s-4 p-4 text-sm font-semibold leading-relaxed ${className}`}
      style={{ borderInlineStartColor: NOTICE_EDGE[tone] }}
    >
      {children}
    </div>
  );
}

/**
 * The one field treatment (studio + guest-test): chrome surface
 * and ink in both themes — never raw white with a hex fallback
 * glaring in dark mode. 44px floor via min-h-11 + py-3.
 */
export const roomFieldClass =
  "min-h-11 w-full rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-surface)] px-4 py-3 text-[var(--chrome-ink)]";

/** Quiet helper text under a field/section — token ink-2
 * (6.57:1), never opacity-faded ink that drops under AA. */
export const roomHintClass = "chrome-ink-2 text-sm leading-relaxed";

/**
 * Field-error primitive (Lane E S1-2): label + hint + inline
 * error wired to the field itself — aria-invalid and
 * aria-describedby naming hint then error, so the person (and
 * their screen reader) never maps a top-of-form message back
 * to a field by guessing. The child input is cloned with the
 * wiring; values live in caller state and are never cleared
 * on error. Whole-operation failures keep StateNotice.
 */
import { cloneElement, isValidElement, type ReactElement } from "react";

export function RoomField({
  id, label, hint, error, children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean).join(" ") || undefined;
  const field = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })
    : children;
  return (
    <div>
      <label htmlFor={id} className="eyebrow block">{label}</label>
      <div className="mt-2">{field}</div>
      {hint && <p id={`${id}-hint`} className="chrome-ink-2 mt-1 text-sm leading-relaxed">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert"
          className="mt-1 text-sm font-semibold leading-relaxed"
          style={{ color: "var(--chrome-danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Smooth only when the person allows motion (Lane E: reduced
 *  motion honoured everywhere motion exists, JS scrolls too). */
export function scrollBehavior(): ScrollBehavior {
  return typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto" : "smooth";
}

/** Show/hide for password fields (Lane E S3-14): 44px, labelled
 *  in words, never an icon a first-timer must decode. */
export function PasswordToggle({ shown, onToggle, showLabel, hideLabel }: {
  shown: boolean;
  onToggle: () => void;
  showLabel: string;
  hideLabel: string;
}) {
  return (
    <button type="button" aria-pressed={shown} onClick={onToggle}
      className="pill-action shrink-0 rounded-full border px-4 py-2 text-sm font-semibold">
      {shown ? hideLabel : showLabel}
    </button>
  );
}
