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
 * The one VALUE import is venueName from ./i18n-core — a pure
 * module (one type import, no server code), so the bundle stays
 * client-safe.
 */
import type { TemplateSummary } from "./templates";
import { venueName, type Lang } from "./i18n-core";

/**
 * Phase 3 (M6): the one-line hall summary a template list row
 * shows. A hall-less template has no venue name, no tables and no
 * seats — it renders the no-hall line instead of "undefined · 0
 * tables · 0 seats". The two strings come from the dictionary
 * (templatesNoHall / templatesTablesSeats) so both languages stay
 * pure; the helper itself is dict-free and unit-testable. The
 * picker and the dashboard list share it so the two rows can never
 * drift apart.
 *
 * Step 5 (integration round, D4 follow-up): the venue name is
 * localized from the summary's venueId when it names a built-in
 * venue (VENUE_I18N carries the Arabic name); a custom venue has
 * no entry there and falls back to the stored name. The lang
 * defaults to "en" so older call sites keep rendering exactly
 * what they rendered before.
 */
export function templateHallLine(
  t: TemplateSummary,
  noHall: string,
  tablesSeats: string,
  lang: Lang = "en",
): string {
  if (t.venueName === null) return noHall;
  const name =
    t.venueId !== null
      ? venueName({ id: t.venueId, name: t.venueName }, lang)
      : t.venueName;
  return `${name} · ${tablesSeats
    .replace("{tables}", String(t.tables))
    .replace("{seats}", String(t.seats))}`;
}
