"use client";

/**
 * Dark mode provider — next-themes, the researched standard for the
 * App Router (see REPORT.md §v1.3 for the sources).
 *
 * Why this library and not a hand-rolled context: the server renders
 * before it can know the user's preference, so any theme logic that
 * runs in React paints the wrong theme first (the "flash"). next-themes
 * injects a tiny blocking script that reads localStorage +
 * prefers-color-scheme and sets the `dark` class on <html> BEFORE the
 * first paint — no flash, no hydration mismatch (hence
 * suppressHydrationWarning in layout.tsx).
 *
 * - attribute="class": the `dark` class on <html> drives globals.css.
 * - defaultTheme="system": a first-time visitor follows their OS.
 * - enableSystem: "System" stays a real choice in the toggle.
 * - disableTransitionOnChange: theme switching is instant — a
 *   300ms colour transition on every element looks like a slow fade
 *   and fights the skeleton/enter animations.
 */
import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

export function ThemeProvider({
  children,
  nonce,
}: {
  children: ReactNode;
  /** CSP nonce from middleware, forwarded to the inline theme script. */
  nonce?: string;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
    >
      {children}
    </NextThemesProvider>
  );
}
