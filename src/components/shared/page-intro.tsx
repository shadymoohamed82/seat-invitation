/**
 * The one content-distribution grammar for a shell surface
 * (Identity34; GOV.UK front-loaded plain words, NN/g scan-first,
 * Waheed emotion→one distinct element→one next step):
 *
 *   eyebrow (where am I, small) → title (the one loud line) →
 *   why (one plain subline: what this place does for you) →
 *   ONE vivid verb (the next step) → cards by importance →
 *   quiet secondaries. Never two vivid verbs, never a title
 *   that needs the subline to be understood, never internal
 *   feature state in guest words.
 *
 * States follow the same grammar: empty teaches + first action,
 * no-results says why + how to widen, error says what happened
 * + how to fix it (never blame, never a bare code), loading is
 * shaped like the content it replaces.
 *
 * Server-safe leaf: copy is the caller's (dictionary-owned,
 * EN/AR purity); no strings live here.
 */
import type { ReactNode } from "react";

export function PageIntro({
  eyebrow,
  title,
  why,
  action,
  quiet,
  size = "standard",
}: {
  eyebrow?: string;
  title: string;
  /** One plain line: what this place does for the person. */
  why?: string;
  /** The one vivid next step (caller-built pill/link). */
  action?: ReactNode;
  /** Quiet secondaries beside/below the one verb. */
  quiet?: ReactNode;
  size?: "standard" | "slim";
}) {
  if (size === "slim") {
    return (
      <>
        <h1 className="chrome-title chrome-ink mt-4 text-2xl leading-tight sm:text-3xl">{title}</h1>
        {why && <p className="chrome-ink-2 mt-1 text-[13px] leading-relaxed">{why}</p>}
        {(action || quiet) && (
          <div className="mt-4 flex flex-wrap items-center gap-3">{action}{quiet}</div>
        )}
      </>
    );
  }
  return (
    <div className="mt-8">
      {eyebrow && <p className="eyebrow eyebrow-gold">{eyebrow}</p>}
      <h1 className="chrome-title chrome-ink mt-2 text-4xl leading-[1.05] sm:text-5xl">{title}</h1>
      {why && <p className="chrome-ink-2 mt-2 max-w-md text-sm leading-relaxed">{why}</p>}
      {(action || quiet) && (
        <div className="mt-5 flex flex-wrap items-center gap-3">{action}{quiet}</div>
      )}
    </div>
  );
}
