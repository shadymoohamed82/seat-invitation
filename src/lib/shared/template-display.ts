/**
 * Template display helpers — CLIENT-SAFE (pure, no server imports).
 *
 * Step 2 (feature boundaries, 2a): moved here from
 * src/lib/template-display.ts — the picker, the dashboard list and
 * /home import these helpers by VALUE from client components, so
 * they cannot live behind the templates feature's server barrel
 * (index -> templates.ts -> db -> pg breaks `next build`).
 *
 * The template library itself (src/features/templates/templates.ts)
 * is server-only:
 * it reads the database. These helpers are the part the client
 * components need (the picker and the dashboard list), so they live
 * here instead: importing them from "@/lib/templates" would drag
 * the database driver (pg) into the client bundle and break the
 * production build ("Can't resolve 'net'"). Only the TemplateSummary
 * TYPE is imported, and type imports are erased at compile time.
 * The one VALUE import is venueName from ../i18n-core — a pure
 * module (one type import, no server code), so the bundle stays
 * client-safe.
 */
import type { TemplateSummary } from "@/lib/templates";
import { venueName, type Lang } from "../i18n-core";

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
  seatingOffText?: string,
): string {
  if (t.venueName === null) return noHall;
  const name =
    t.venueId !== null
      ? venueName({ id: t.venueId, name: t.venueName }, lang)
      : t.venueName;
  // Step 6 (integration round, D5): a hall saved with seating
  // turned off has a venue but no seats — the row says so instead
  // of a tables/seats count that would lie. Without the text the
  // caller falls back to the count (older call sites keep
  // rendering what they rendered before).
  if (t.seatingOff === true && seatingOffText) return `${name} · ${seatingOffText}`;
  return `${name} · ${tablesSeats
    .replace("{tables}", String(t.tables))
    .replace("{seats}", String(t.seats))}`;
}

/**
 * Step 6 (integration round, E P7): the simple text filter every
 * template list shows once it exceeds ~5 rows. Matches the
 * template name, the venue name and the source-event name,
 * case-insensitive, trimmed — an empty query returns the list
 * unchanged. Pure, so the picker, the dashboard list and /home
 * filter identically and the matching itself is unit-testable.
 */
export function filterTemplateSummaries(
  list: TemplateSummary[],
  query: string,
): TemplateSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((t) =>
    [t.name, t.venueName ?? "", t.sourceEventName ?? ""].some((field) =>
      field.toLowerCase().includes(q),
    ),
  );
}

/**
 * Step 6 (integration round, E P7): warn (never block) when the
 * host saves or renames to a name the library already has.
 * Case-insensitive, trimmed; `exceptId` excludes the template
 * being renamed, so renaming to its own current name never warns.
 */
export function isDuplicateTemplateName(
  list: TemplateSummary[],
  name: string,
  exceptId?: string,
): boolean {
  const clean = name.trim().toLowerCase();
  if (!clean) return false;
  return list.some(
    (t) => t.id !== exceptId && t.name.trim().toLowerCase() === clean,
  );
}

/**
 * Where a home template row lands: the EXISTING creation flow
 * with the template pre-loaded — not a rebuilt flow. The
 * TemplatePicker on /events/new reads ?template=<id> on mount and
 * fetches the single template with the session (the host is
 * signed in here, so no &fromEvent= is needed — the dashboard's
 * link carries it only for secret-link hosts). Applying it from
 * there follows the existing all-or-nothing apply rules.
 *
 * Step 6 (integration round, E P6): this used to live in
 * organizer-home.ts, a server lib — but /home's template list is
 * a client component now, and importing the helper from there
 * dragged pg into the client bundle ("Can't resolve 'net'").
 * A pure string builder belongs here, with the other client-safe
 * template helpers. organizer-home.ts re-exports it, so existing
 * server-side imports keep working.
 */
export function homeTemplateUseHref(templateId: string): string {
  return `/events/new?template=${encodeURIComponent(templateId)}`;
}
