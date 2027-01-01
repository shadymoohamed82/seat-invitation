"use client";

/**
 * FrameNavItem — the ONE host-frame destination (check12-b markup
 * merge). Check10 unified the two frames in CSS (globals.css (former frame-unify section):
 * one active language, one focus ring, 44px floor) and check11-c
 * extracted the ArchMark glyph, but the markup still lived in three
 * hand-rolled copies: wayfinding pill (HostHeader), dashboard
 * rail/bar/sheet (HostMenu) and dashboard header pills
 * (DashboardHeader) — three icon wrappers, three label spans, the
 * active class spelled three ways (is-active / host-rail-item-on /
 * aria-current alone), pill height 40px under the 44px floor.
 *
 * Every frame destination now renders through here. Placement
 * shapes stay (a rail is vertical, a bar is a pill — Waheed's one
 * distinct element is the gold dot + ring from globals.css (former frame-unify section),
 * identical in both); what is unified is the item: icon+label,
 * is-active + aria-current together (never colour alone), legacy
 * classes kept so globals.css (former frame-unify section) keeps settling the cascade,
 * logical properties only (RTL mirrors), reduced-motion in markup.
 * No copy of its own — labels arrive from the caller's dictionary,
 * so EN/AR purity cannot break here. Guest/door never mount this.
 */
import type { CSSProperties, KeyboardEventHandler, MouseEventHandler, ReactNode, Ref } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export type FrameNavVariant = "wayfinding" | "rail" | "bar" | "sheet" | "pill";

const VARIANT_CLASS: Record<FrameNavVariant, string> = {
  wayfinding: "wayfinding-link",
  rail: "host-rail-item flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold",
  bar: "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2",
  sheet: "flex min-h-[52px] w-full items-center gap-3 px-5 text-base font-semibold",
  pill: "host-action-pill",
};

const ICON_SIZE: Record<FrameNavVariant, number> = {
  wayfinding: 18, rail: 20, bar: 22, sheet: 20, pill: 16,
};

export default function FrameNavItem({
  variant,
  href,
  label,
  Icon,
  active = false,
  next = false,
  badge,
  hint,
  ariaLabel,
  id,
  className = "",
  onClick,
  buttonRef,
  ariaHaspopup,
  ariaExpanded,
  ariaControls,
  onKeyDown,
}: {
  variant: FrameNavVariant;
  /** Anchor (#…), route, or omitted for a button (bar More). */
  href?: string;
  label: ReactNode;
  Icon: LucideIcon;
  active?: boolean;
  /** Single-gold next step (wayfinding New event); yields to active. */
  next?: boolean;
  badge?: ReactNode;
  /** Plain-words second line (rail/sheet): what this section is
   *  for, in the caller's dictionary words. Never on bar/pill —
   *  those stay one short labelled word (choice diet). */
  hint?: ReactNode;
  /** Full spoken name when the visible label is the short form
   *  (mobile bar: "Door" spoken as its section heading). */
  ariaLabel?: string;
  id?: string;
  /** Caller material only (night ink / gold); shape lives here. */
  className?: string;
  onClick?: MouseEventHandler;
  buttonRef?: Ref<HTMLButtonElement>;
  ariaHaspopup?: "dialog" | "menu";
  ariaExpanded?: boolean;
  ariaControls?: string;
  onKeyDown?: KeyboardEventHandler;
}) {
  // Gold material (demo setup pill) replaces the pill material —
  // still exactly one gold, still the 44px floor below.
  const variantClass =
    variant === "pill" && className.includes("btn-primary") ? "" : VARIANT_CLASS[variant];
  const cls = [
    "frame-item",
    variantClass,
    active ? "is-active" : "",
    active && variant === "rail" ? "host-rail-item-on" : "",
    next && !active ? "is-next" : "",
    "motion-reduce:transition-none motion-reduce:transform-none",
    className,
  ].filter(Boolean).join(" ");
  // The pill sheet's unlayered 2.5rem beats Tailwind utilities, so
  // the 44px floor rides inline for pills; other variants already
  // clear it in CSS (wayfinding/rail 44, bar 56, sheet 52).
  const style: CSSProperties | undefined =
    variant === "pill" ? { minHeight: 44 } : undefined;
  const inner = (
    <>
      <span className="relative shrink-0">
        <Icon aria-hidden="true" size={ICON_SIZE[variant]} strokeWidth={1.8} />
        {badge}
      </span>
      <span className={variant === "rail" || variant === "sheet" ? "flex min-w-0 flex-col" : variant === "bar" ? "text-xs font-semibold leading-tight" : undefined}>
        <span className={variant === "rail" ? "truncate" : undefined}>{label}</span>
        {hint && (variant === "rail" || variant === "sheet") && (
          <span className="truncate text-xs font-normal opacity-70">{hint}</span>
        )}
      </span>
      {/* Active is never colour alone: a gold marker rides beside
          the label in rail/bar/sheet (aria-current says it too). */}
      {active && variant !== "pill" && variant !== "wayfinding" && (
        <span aria-hidden="true" data-frame-active-marker
          className={variant === "bar"
            ? "bg-gold-solid absolute top-1 h-1.5 w-1.5 rounded-full"
            : "bg-gold-solid ms-auto h-2 w-2 shrink-0 rounded-full"} />
      )}
    </>
  );
  const shared = {
    id,
    "aria-label": ariaLabel,
    className: cls,
    style,
    onClick,
    onKeyDown,
    "aria-controls": ariaControls,
    "aria-current": active ? (variant === "wayfinding" ? "page" : "true") : undefined,
  } as const;
  if (!href) {
    return (
      <button {...shared} ref={buttonRef} type="button"
        aria-haspopup={ariaHaspopup} aria-expanded={ariaExpanded}>
        {inner}
      </button>
    );
  }
  return href.startsWith("#") ? (
    <a {...shared} href={href}>{inner}</a>
  ) : (
    <Link {...shared} href={href}>{inner}</Link>
  );
}
