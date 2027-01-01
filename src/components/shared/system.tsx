/**
 * Design40 SYSTEM primitives — the one contract every lane uses.
 *
 * Whole-platform justification: DESIGN.md "Design40 system map"
 * (persona / journey / data / state). Shapes here are not page
 * choices: 56px header grammar, two button shapes, rows for
 * repeated things, verdict first, sticky bar <= 64px, sheets for
 * editing. A bare primitive is finished — call sites add only
 * layout (margin/width), never padding/radius/font-size/shadow/
 * opacity. Copy is the caller's (dictionary-owned, EN/AR purity);
 * no strings live here. Server-safe leaf: no hooks, no dictionary.
 *
 * Deprecated aliases (.btn-primary, .card, .chrome-btn-
 * secondary, .btn-secondary, .field) resolve into the same
 * closed sets in globals.css for legacy call sites; new code uses
 * these primitives / true names only.
 */
import type { MouseEventHandler, ReactNode } from "react";

/** One page shell: gutter + measure owned here, never per page. */
export function PageShell({
  width = "marketing",
  className = "",
  children,
}: {
  /** marketing 1120 / reading 720 / studio canvas 430. */
  width?: "marketing" | "reading" | "studio";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`sys-shell ${className}`} data-shell-width={width}>
      {children}
    </div>
  );
}

/**
 * One 56px header grammar. Public = nav row variant, studio = step
 * row variant, organizer = app-bar; geometry never changes. Door
 * renders no header; Night is absent when door is off (the caller
 * omits the tab — capability by data, no ghost).
 */
export function AppHeader({
  variant,
  start,
  title,
  end,
  row,
}: {
  variant: "public" | "studio" | "organizer";
  start?: ReactNode;
  title?: ReactNode;
  end?: ReactNode;
  /** Nav row (public) or step row (studio) under the 56px bar. */
  row?: ReactNode;
}) {
  return (
    <header className="sys-header" data-header-variant={variant}>
      <div className="sys-header-bar">
        {start}
        {title && <p className="sys-header-title">{title}</p>}
        {end && <div className="sys-header-end">{end}</div>}
      </div>
      {row && <div className="sys-header-row">{row}</div>}
    </header>
  );
}

type ActionProps = {
  children: ReactNode;
  href?: string;
  className?: string;
  disabled?: boolean;
  /** Reason beside a disabled control is the caller's duty. */
  type?: "button" | "submit";
  onClick?: MouseEventHandler;
  ariaLabel?: string;
};

/** The one vivid primary per screen: filled pill, 52px. */
export function PrimaryAction({ children, href, className = "", disabled, type = "button", onClick, ariaLabel }: ActionProps) {
  if (href && !disabled) {
    return <a href={href} onClick={onClick} aria-label={ariaLabel} className={`btn-primary ${className}`}>{children}</a>;
  }
  return (
    <button type={type} disabled={disabled} onClick={onClick} aria-label={ariaLabel}
      aria-disabled={disabled || undefined} className={`btn-primary ${className}`}>
      {children}
    </button>
  );
}

/** The one secondary shape: outline pill, 48px. Never vivid. */
export function SecondaryAction({ children, href, className = "", disabled, type = "button", onClick, ariaLabel }: ActionProps) {
  if (href && !disabled) {
    return <a href={href} onClick={onClick} aria-label={ariaLabel} className={`btn-secondary ${className}`}>{children}</a>;
  }
  return (
    <button type={type} disabled={disabled} onClick={onClick} aria-label={ariaLabel}
      aria-disabled={disabled || undefined} className={`btn-secondary ${className}`}>
      {children}
    </button>
  );
}

/**
 * Repeated things are rows, never card-per-thing: 56px (64 with a
 * meta line), hairline divider, one trailing status word OR
 * chevron OR one 44px action. Editing opens a sheet; a row never
 * carries always-open fields or two status pills.
 */
export function ListRow({
  href,
  leading,
  title,
  meta,
  trailing,
  onClick,
}: {
  href?: string;
  leading?: ReactNode;
  title: ReactNode;
  /** Unit-carrying metadata, e.g. "2 seats · Invited". */
  meta?: ReactNode;
  trailing?: ReactNode;
  onClick?: MouseEventHandler;
}) {
  const body = (
    <>
      {leading}
      <span className="sys-row-main">
        <span className="sys-row-title">{title}</span>
        {meta && <span className="sys-row-meta">{meta}</span>}
      </span>
      {trailing && <span className="sys-row-trailing">{trailing}</span>}
    </>
  );
  const cls = meta ? "sys-row sys-row-two-line" : "sys-row";
  return href ? (
    <a href={href} onClick={onClick} className={cls}>{body}</a>
  ) : (
    <div onClick={onClick} className={cls}>{body}</div>
  );
}

/**
 * Verdict first: one sentence of truth, one unit-carrying fact
 * line, one primary that does what the verdict names. If nothing
 * needs the person, the verdict says so and there is no vivid
 * urgency anywhere on the screen.
 */
export function VerdictBlock({
  verdict,
  fact,
  action,
  dataAttrs,
}: {
  verdict: ReactNode;
  fact?: ReactNode;
  action?: ReactNode;
  dataAttrs?: Record<string, string | boolean>;
}) {
  return (
    <section className="sys-verdict-block">
      <p {...dataAttrs} className="sys-verdict">{verdict}</p>
      {fact && <p className="sys-fact">{fact}</p>}
      {action && <div className="sys-verdict-action">{action}</div>}
    </section>
  );
}

/** One sticky pattern: <= 64px, the screen's primary + at most one secondary. */
export function StickyActionBar({ children }: { children: ReactNode }) {
  return <div className="sys-sticky-bar">{children}</div>;
}

/**
 * Editing lives in sheets (bottom sheet mobile, dialog desktop):
 * radius 24 top, title, one primary at the foot, destructive
 * action separated and named by the caller. Focus trap / return
 * is the caller's dialog wiring; this shell owns geometry only.
 */
export function SheetShell({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="sys-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <h2 className="sys-sheet-title">{title}</h2>
      <div className="sys-sheet-body">{children}</div>
      {footer && <div className="sys-sheet-footer">{footer}</div>}
    </section>
  );
}
