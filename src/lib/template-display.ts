/**
 * Template display helpers — CLIENT-SAFE (pure, no server imports).
 *
 * The template library itself (src/lib/templates.ts) is server-only:
 * it reads the database. These helpers are the part the client
 * components need (the picker and the dashboard list), so they live
 * here instead: importing them from "@/lib/templates" would drag
 * the database driver (pg) into the client bundle and break the
 * production build ("Can't resolve 'net'"). Only the TemplateSummary
 * TYPE is imported, and type imports are erased at compile time.
 */
import type { TemplateSummary } from "./templates";

/**
 * Phase 3 (M6): the one-line hall summary a template list row
 * shows. A hall-less template has no venue name, no tables and no
 * seats — it renders the no-hall line instead of "undefined · 0
 * tables · 0 seats". The two strings come from the dictionary
 * (templatesNoHall / templatesTablesSeats) so both languages stay
 * pure; the helper itself is dict-free and unit-testable. The
 * picker and the dashboard list share it so the two rows can never
 * drift apart.
 */
export function templateHallLine(
  t: TemplateSummary,
  noHall: string,
  tablesSeats: string,
): string {
  if (t.venueName === null) return noHall;
  return `${t.venueName} · ${tablesSeats
    .replace("{tables}", String(t.tables))
    .replace("{seats}", String(t.seats))}`;
}
