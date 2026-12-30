"use client";

/** Theme toggle leaf (Detail30 bundle: pricing/landing import
 *  this directly, never the ui barrel with countdown/hold/copy). */
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useLang } from "../LanguageProvider";

/**
 * Theme toggle — light / dark / system, cycling in that order.
 *
 * Researched pattern (next-themes): the server does not know the
 * theme, so the control renders only after mount — otherwise the
 * server HTML (no icon) and the client HTML (sun/moon) mismatch and
 * React warns. The choice is persisted by next-themes (localStorage)
 * and "System" follows the OS until the user picks otherwise.
 */
export function ThemeToggle() {
  const { dict } = useLang();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    // Same size as the real button, so the header never jumps.
    return <span className="h-11 w-11 shrink-0 rounded-full border border-current opacity-0" aria-hidden />;
  }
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
      className="chrome-ink-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-current transition"
    >
      {/* L-12(b): the sun/moon icon cross-fades 200 ms (opacity only,
          the L-12 curve) instead of swapping. All three icons stay
          mounted, stacked; only the current one is opaque. */}
      <span className="relative block h-4 w-4" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "light" ? 1 : 0 }}
          aria-hidden
        ><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "dark" ? 1 : 0 }}
          aria-hidden
        ><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="theme-icon absolute inset-0 h-4 w-4"
          style={{ opacity: current === "system" ? 1 : 0 }}
          aria-hidden
        ><rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
      </span>
    </button>
  );
}

