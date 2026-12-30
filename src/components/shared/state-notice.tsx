/**
 * The one state grammar (Detail30-D): empty / error / success /
 * info share one shape — icon + word (never colour alone),
 * title, plain reason, one next action. Loading stays in
 * shared/loading.tsx (tiers + skeletons); teaching empty states
 * with a worked example stay TeachingEmptyState. This leaf is
 * for the plain in-place states every surface kept hand-rolling.
 * Copy is the caller's (dictionary-owned, EN/AR purity); no
 * strings live here. Error announces (alert), the rest are
 * polite status. Entrance motion is CSS (.state-notice in
 * identity.css): final state is the default, so reduced motion
 * and no-animation both show the finished notice instantly.
 */
import type { ReactNode } from "react";

/** empty = nothing here yet (teach + first action);
    no-results = a filter/search hid things (say why +
    how to widen).
    Never use one for the other — the remedy differs. */
export type StateVariant = "empty" | "no-results" | "error" | "success" | "info";

const MARK: Record<StateVariant, string> = {
  empty: "○",
  "no-results": "⌕",
  error: "!",
  success: "✓",
  info: "i",
};

export function StateNotice({
  variant,
  title,
  reason,
  action,
  className = "",
}: {
  variant: StateVariant;
  title: string;
  reason?: string;
  /** One next step (button/link), caller-built and labelled. */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      data-state-variant={variant}
      className={`state-notice state-notice-${variant} ${className}`}
    >
      {variant === "success" ? (
        <span aria-hidden className="motion-success-check state-notice-mark">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
            <path
              className="motion-success-check-path"
              pathLength={1}
              d="M2.5 8.5 6 12 13.5 4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ) : (
        <span aria-hidden className="state-notice-mark">{MARK[variant]}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {reason && <p className="mt-1 text-sm">{reason}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
