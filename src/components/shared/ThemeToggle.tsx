"use client";

/** Theme toggle leaf (Detail30 bundle: pricing/landing import
 *  this directly, never the ui barrel with countdown/hold/copy). */
import { useTheme } from "next-themes";
import { useLang } from "../LanguageProvider";

/**
 * Theme toggle — light / dark / system, cycling in that order.
 *
 * Product41 root fix (theme icon invisible in the hero): the old
 * control rendered an opacity-0 placeholder until mount, so on
 * slow hydration the header showed an empty gap — a control that
 * exists but cannot be seen or tapped. Now all three icons
 * (sun/moon/monitor) stay mounted and render on the server;
 * next-themes reports no theme until mount, so server and first
 * client paint agree on the system icon, then only the current
 * choice is opaque — visible in the first paint, no hydration
 * mismatch, cross-fade on the motion token.
 */
export function ThemeToggle() {
  const { dict } = useLang();
  const { theme, setTheme } = useTheme();
  const order = ["light", "dark", "system"] as const;
  const current = (order as readonly string[]).includes(theme ?? "")
    ? (theme as (typeof order)[number])
    : "system";
  const next = order[(order.indexOf(current) + 1) % order.length];
  const label =
    current === "light"
      ? dict.themeLight
      : current === "dark"
        ? dict.themeDark
        : dict.themeSystem;
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      title={`${dict.themeMode}: ${label}`}
      aria-label={`${dict.themeMode}: ${label}`}
      className="theme-toggle inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border p-0"
    >
      <span className="relative block h-[18px] w-[18px]" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ opacity: current === "light" ? 1 : 0 }} className="theme-icon theme-icon-sun absolute inset-0 h-[18px] w-[18px]" aria-hidden
        ><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: current === "dark" ? 1 : 0 }} className="theme-icon theme-icon-moon absolute inset-0 h-[18px] w-[18px]" aria-hidden
        ><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: current === "system" ? 1 : 0 }} className="theme-icon theme-icon-monitor absolute inset-0 h-[18px] w-[18px]" aria-hidden
        ><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
      </span>
    </button>
  );
}
