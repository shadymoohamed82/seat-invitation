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
 * here instead: importing them from the feature would drag
 * the database driver (pg) into the client bundle and break the
 * production build ("Can't resolve 'net'"). Only template TYPES are
 * imported (from shared/template-types since check7), erased at
 * compile time.
 * The one VALUE import is venueName from ../i18n-core — a pure
 * module (one type import, no server code), so the bundle stays
 * client-safe.
 */
import type { TemplateSnapshot, TemplateSummary } from "@/lib/shared/template-types";
import {
  formatSeatCount,
  formatTableCount,
  mealOptionsLine,
  venueName,
  type Dict,
  type Lang,
} from "../i18n-core";
import { normalizeSearchText } from "./guest-filter";

/**
 * Phase 3 (M6): the one-line hall summary a template list row
 * shows. A hall-less template has no venue name, no tables and no
 * seats — it renders the no-hall line instead of "undefined · 0
 * tables · 0 seats". The picker and the dashboard list share it so
 * the two rows can never drift apart.
 *
 * Step 5 (integration round, D4 follow-up): the venue name is
 * localized from the summary's venueId when it names a built-in
 * venue (VENUE_I18N carries the Arabic name); a custom venue has
 * no entry there and falls back to the stored name.
 *
 * Step 6 (integration round, D5): a hall saved with seating
 * turned off has a venue but no seats — the row says so instead
 * of a tables/seats count that would lie.
 *
 * Details Wave 1 (audit S2): the counts go through
 * formatTableCount/formatSeatCount — the old "{tables} tables ·
 * {seats} seats" template read "1 tables · 1 seats" and, in
 * Arabic, "10 ترابيزات" against the product's طاولة elsewhere.
 * One derivation, correct plurals, one word for a table.
 */
export function templateHallLine(
  t: TemplateSummary,
  dict: Dict,
  lang: Lang = "en",
): string {
  if (t.venueName === null) return dict.templatesNoHall;
  const name =
    t.venueId !== null
      ? venueName({ id: t.venueId, name: t.venueName }, lang)
      : t.venueName;
  if (t.seatingOff === true) return `${name} · ${dict.templatesSeatingOff}`;
  return `${name} · ${formatTableCount(t.tables, lang)} · ${formatSeatCount(t.seats, lang)}`;
}

function previewEventTypeLabel(
  eventType: TemplateSnapshot["eventType"],
  dict: Dict,
): string {
  switch (eventType) {
    case "annual-dinner":
      return dict.eventTypeAnnualDinner;
    case "wedding":
      return dict.eventTypeWedding;
    case "engagement":
      return dict.eventTypeEngagement;
    case "katb-kitab":
      return dict.eventTypeKatbKitab;
    case "henna":
      return dict.eventTypeHenna;
    case "birthday":
      return dict.eventTypeBirthday;
    case "graduation":
      return dict.eventTypeGraduation;
    case "baby-shower":
      return dict.eventTypeBabyShower;
    case "standing-reception":
      return dict.eventTypeStandingReception;
    case "conference":
      return dict.eventTypeConference;
    case "open-house":
      return dict.eventTypeOpenHouse;
    default:
      return dict.eventTypeCustom;
  }
}

/**
 * Details Wave 1 (Wave 0 §4): the preview's settings rows, derived
 * from the snapshot itself — one true story. The wedding starter
 * card said "No hall · no seats" while its preview claimed
 * "Seating: On — guests pick their seats" and "Seat cap: No cap",
 * because the rows were a fixed list and seatingOff only looked
 * inside a hall that was not there. Now a row exists only when
 * the setting it names can act:
 * - seat picks + seat cap + auto-approve need seats being picked
 *   (a hall with seating on); the cap additionally needs the
 *   general link it caps;
 * - general-link-open needs a general link;
 * - the waiting-guests line needs someone who can wait (general
 *   link or approval picks);
 * - the seating row always answers, in the snapshot's own terms:
 *   on, off in a hall, or off because there is no hall.
 * Pure and dict-driven, so the truth table is unit-testable for
 * every starter in both languages.
 */
export function templatePreviewRows(
  snapshot: TemplateSnapshot,
  dict: Dict,
  lang: Lang = "en",
): Array<[string, string]> {
  const hall = snapshot.hall;
  const seatingOn = hall !== null && hall.seatingOff !== true;
  const rows: Array<[string, string]> = [
    [dict.templatesPreviewEventType, previewEventTypeLabel(snapshot.eventType, dict)],
    [
      dict.templatesPreviewMeals,
      snapshot.mealOptions.length > 0
        ? mealOptionsLine(snapshot.mealOptions, snapshot.mealOptionsAr, lang)
        : dict.eventTypeSummaryNoMeals,
    ],
    [
      dict.templatesPreviewDoor,
      snapshot.doorMode === "qr" ? dict.doorModeQr : dict.doorModeNameList,
    ],
    [
      dict.templatesPreviewLink,
      snapshot.linkMode === "private" ? dict.privatePerGuest : dict.generalLink,
    ],
  ];
  if (seatingOn) {
    rows.push([
      dict.templatesPreviewPick,
      snapshot.pickMode === "instant" ? dict.dialInstant : dict.dialApproval,
    ]);
    if (snapshot.linkMode === "general") {
      rows.push([
        dict.templatesPreviewSeatCap,
        snapshot.seatCap === null
          ? dict.templatesPreviewSeatCapNone
          : String(snapshot.seatCap),
      ]);
    }
  }
  if (snapshot.linkMode === "general") {
    rows.push([
      dict.templatesPreviewGeneralOpen,
      snapshot.generalOpen ? dict.templatesPreviewYes : dict.templatesPreviewNo,
    ]);
  }
  if (seatingOn && snapshot.pickMode === "approval") {
    rows.push([
      dict.templatesPreviewAutoApprove,
      snapshot.autoApproveClean ? dict.templatesPreviewYes : dict.templatesPreviewNo,
    ]);
  }
  if (snapshot.linkMode === "general" || snapshot.pickMode === "approval") {
    rows.push([
      dict.templatesPreviewApproval,
      snapshot.approvalExpectation ?? dict.templatesPreviewApprovalNone,
    ]);
  }
  rows.push(
    [
      dict.templatesPreviewQuestions,
      snapshot.customQuestions.length > 0
        ? snapshot.customQuestions.join(" · ")
        : dict.templatesPreviewQuestionsNone,
    ],
    [
      dict.templatesPreviewSeating,
      seatingOn
        ? dict.templatesPreviewSeatingOn
        : hall !== null
          ? dict.templatesPreviewSeatingOff
          : dict.templatesPreviewSeatingNoHall,
    ],
  );
  return rows;
}

/**
 * Step 6 (integration round, E P7): the text filter every
 * template list shows once it exceeds ~5 rows. Templates
 * intelligence (Shady 2026-12-16, customer shoes): a returning
 * organizer remembers a saved night the way they typed it —
 * Arabic orthography variants (ة/ه, ي/ى, hamza, Arabic-Indic
 * digits) and words spanning name + venue ("annual grand",
 * "فرح حديقة"). Matching therefore reuses the guest search's
 * one folding (normalizeSearchText), every query token must
 * land somewhere across name/venue/source-event, and name
 * matches rank above venue-only matches (stable within a
 * tier, library order kept). An empty query returns the list
 * unchanged. Pure, so the picker, the dashboard list and
 * /home filter identically and matching is unit-testable.
 */
export function filterTemplateSummaries(
  list: TemplateSummary[],
  query: string,
): TemplateSummary[] {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return list;
  const ranked: Array<{ t: TemplateSummary; tier: number; i: number }> = [];
  list.forEach((t, i) => {
    const name = normalizeSearchText(t.name);
    const fields = [name, t.venueName ?? "", t.sourceEventName ?? ""].map(
      (field, at) => (at === 0 ? field : normalizeSearchText(field)),
    );
    if (!tokens.every((token) => fields.some((f) => f.includes(token))))
      return;
    const tier = tokens.every((token) => name.includes(token)) ? 0 : 1;
    ranked.push({ t, tier, i });
  });
  return ranked
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map((r) => r.t);
}

/**
 * Step 6 (integration round, E P7): warn (never block) when the
 * host saves or renames to a name the library already has.
 * Same Arabic-aware folding as the search, so "فرح ساره" warns
 * against the saved "فرح سارة"; `exceptId` excludes the
 * template being renamed, so its own current name never warns.
 */
export function isDuplicateTemplateName(
  list: TemplateSummary[],
  name: string,
  exceptId?: string,
): boolean {
  const clean = normalizeSearchText(name);
  if (!clean) return false;
  return list.some(
    (t) => t.id !== exceptId && normalizeSearchText(t.name) === clean,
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
