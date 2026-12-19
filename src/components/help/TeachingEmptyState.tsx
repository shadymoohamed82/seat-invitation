/**
 * Empty state that teaches by example (shape S10, plan §5.5):
 * the little teddy, what will live here shown as a worked
 * example, and the one action that starts it attached —
 * never a blank grid, never a lecture. Server-renderable;
 * gold stays on the one action (Waheed 60-30-10).
 */
import Link from "next/link";
import { SeatMascot } from "@/components/mascot";

export default function TeachingEmptyState({
  title,
  example,
  action,
  secondary,
}: {
  title: string;
  /** The worked example: what this place looks like alive. */
  example: string;
  action?: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <div
      data-teaching-empty
      className="chrome-card mt-4 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center"
    >
      <SeatMascot state="empty" size={72} className="shrink-0" />
      <div className="min-w-0">
        <p className="text-base font-semibold">{title}</p>
        <p className="chrome-ink-2 mt-1 max-w-xl text-sm leading-relaxed">
          {example}
        </p>
        {(action || secondary) && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {action && (
              <Link
                href={action.href}
                className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-semibold"
              >
                {action.label}
              </Link>
            )}
            {secondary && (
              <Link
                href={secondary.href}
                className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              >
                {secondary.label}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
