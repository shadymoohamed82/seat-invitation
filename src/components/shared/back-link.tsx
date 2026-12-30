/**
 * The one named back link (Design32 Lane C; bold proposal:
 * «‹ المناسبات», «‹ الدعوة» — never a lone arrow a first visitor
 * must decode). Every opened organizer/studio surface answers
 * "where does back go" in words, in the current language, at a
 * 44px target. Copy is the caller's (dictionary-owned, EN/AR
 * purity); the chevron is decoration and flips in RTL. Focus
 * ring is the global :focus-visible token rule. Server-safe.
 */
import Link from "next/link";
import type { MouseEventHandler } from "react";

export function BackLink({
  href,
  label,
  onClick,
  className = "",
}: {
  href: string;
  /** Destination in words, e.g. dict.menuMyEvents. */
  label: string;
  /** e.g. the profile dirty-state guard; navigation stays the link's. */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  className?: string;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      data-back-link
      className={`back-link quiet-link inline-flex min-h-11 items-center gap-1 text-sm font-semibold ${className}`}
    >
      <span aria-hidden="true" className="back-link-chevron inline-block rtl:-scale-x-100">
        ‹
      </span>
      {label}
    </Link>
  );
}
