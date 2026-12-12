"use client";

/**
 * The template preview (Step 6, integration round, E P4).
 *
 * Tapping a template row expands this INLINE, instead of applying
 * blind: the hall mini-map (the snapshot layout through SeatMap,
 * the same compact rendering StepLook uses — a seating-off hall
 * still shows its design, with a note that no seats will be
 * picked), a swatch of the look it brings, and the full settings
 * list the row hides (door mode, link mode, pick mode, seat cap,
 * general-open, auto-approve-clean, approval expectation,
 * questions, event type, meals, seating). A plain line states what
 * is NOT carried (no guests, dates or host link; seating rules as
 * a count only), and a second line says the template brings its own
 * saved look, not the organizer's current brand (F5 — a host who
 * set a brand colour after saving is otherwise surprised when the
 * created event ignores it). Apply is a second, explicit tap:
 * "Use this setup".
 *
 * Hall-less templates get the same preview with no hall section —
 * the settings list is the whole preview. Built-in starters
 * (Step 5) render through the same component with their localized
 * name + description.
 *
 * GUEST: nothing here reaches a guest. HOST: see before you apply.
 */
import { SeatMap } from "@/components/SeatMap";
import { layoutTablesToPreview } from "@/lib/shared/layout-generation";
import { templateHallLine } from "@/lib/shared/template-display";
import type {
  TemplateSnapshot,
  TemplateSummary,
} from "@/lib/templates";
import { mealOptionsLine } from "@/lib/i18n-client";
import type { Dict, Lang } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";

function eventTypeLabel(
  eventType: TemplateSnapshot["eventType"],
  dict: Dict,
): string {
  switch (eventType) {
    case "annual-dinner":
      return dict.eventTypeAnnualDinner;
    case "wedding":
      return dict.eventTypeWedding;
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

export default function TemplatePreview({
  snapshot,
  summary,
  dict,
  lang = "en",
  displayDesc,
  onApply,
  applyHref,
  onClose,
}: {
  snapshot: TemplateSnapshot;
  summary: TemplateSummary;
  dict: Dict;
  lang?: Lang;
  /** A starter's localized description (the row already shows its name). */
  displayDesc?: string;
  /**
   * The second, explicit tap. The picker passes the apply action
   * (fetch + fill); the dashboard and /home pass applyHref instead
   * (a link into the existing creation flow with ?template=).
   * Exactly one of the two is set.
   */
  onApply?: () => void;
  applyHref?: string;
  onClose?: () => void;
}) {
  const hall = snapshot.hall;
  const seatingOff = hall?.seatingOff === true;
  // The look the new event gets: an explicit theme override wins
  // over the hall's own theme; a hall-less template with no
  // override brings no look at all (the section hides).
  const look: VenueTheme | null = snapshot.themeOverride ?? hall?.theme ?? null;
  const rows: Array<[string, string]> = [
    [dict.templatesPreviewEventType, eventTypeLabel(snapshot.eventType, dict)],
    [
      dict.templatesPreviewMeals,
      snapshot.mealOptions.length > 0
        ? // D-1 fix (Step 6 fix): the AR names live in
          // snapshot.mealOptionsAr — joining mealOptions raw
          // leaked English into the Arabic preview. mealOptionsLine
          // renders each meal in the UI language, falling back to
          // the English name per item when no Arabic name exists.
          mealOptionsLine(snapshot.mealOptions, snapshot.mealOptionsAr, lang)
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
    [
      dict.templatesPreviewPick,
      snapshot.pickMode === "instant" ? dict.dialInstant : dict.dialApproval,
    ],
    [
      dict.templatesPreviewSeatCap,
      snapshot.seatCap === null
        ? dict.templatesPreviewSeatCapNone
        : String(snapshot.seatCap),
    ],
    [
      dict.templatesPreviewGeneralOpen,
      snapshot.generalOpen ? dict.templatesPreviewYes : dict.templatesPreviewNo,
    ],
    [
      dict.templatesPreviewAutoApprove,
      snapshot.autoApproveClean ? dict.templatesPreviewYes : dict.templatesPreviewNo,
    ],
    [
      dict.templatesPreviewApproval,
      snapshot.approvalExpectation ?? dict.templatesPreviewApprovalNone,
    ],
    [
      dict.templatesPreviewQuestions,
      snapshot.customQuestions.length > 0
        ? snapshot.customQuestions.join(" · ")
        : dict.templatesPreviewQuestionsNone,
    ],
    [
      dict.templatesPreviewSeating,
      seatingOff ? dict.templatesPreviewSeatingOff : dict.templatesPreviewSeatingOn,
    ],
  ];
  return (
    <div
      className="mt-3 rounded-xl border p-3"
      style={{ borderColor: "#C9A22766" }}
    >
      <h4 className="text-sm font-bold">{dict.templatesPreviewTitle}</h4>
      {displayDesc && (
        <p className="mt-0.5 text-sm opacity-70">{displayDesc}</p>
      )}
      {hall && (
        <div className="mt-3">
          <p className="text-sm font-bold">{dict.templatesPreviewHall}</p>
          <p className="mt-0.5 text-sm opacity-70">
            {templateHallLine(
              summary,
              dict.templatesNoHall,
              dict.templatesTablesSeats,
              lang,
              dict.templatesSeatingOff,
            )}
          </p>
          <div
            className="mt-2 overflow-hidden rounded-xl"
            style={{ background: hall.theme.bg }}
          >
            <SeatMap
              tables={layoutTablesToPreview(hall.layout)}
              theme={hall.theme}
              features={hall.features}
              compact
              showLegend={false}
            />
          </div>
          {seatingOff && (
            <p className="mt-2 text-sm font-semibold">
              {dict.templatesPreviewSeatingOffNote}
            </p>
          )}
        </div>
      )}
      {look && (
        <div className="mt-3">
          <p className="text-sm font-bold">{dict.templatesPreviewLook}</p>
          <div className="mt-1 flex gap-1.5" aria-label={dict.templatesPreviewLook}>
            {(
              [
                ["bg", look.bg],
                ["surface", look.surface],
                ["ink", look.ink],
                ["gold", look.gold],
                ["burgundy", look.burgundy],
              ] as Array<[string, string]>
            ).map(([key, color]) => (
              <span
                key={key}
                title={key}
                className="inline-block h-6 w-6 rounded-full border"
                style={{ background: color, borderColor: "#C9A22766" }}
              />
            ))}
          </div>
        </div>
      )}
      <div className="mt-3">
        <p className="text-sm font-bold">{dict.templatesPreviewSettings}</p>
        <dl className="mt-1 space-y-1">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 text-sm">
              <dt className="opacity-70">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-3 text-sm opacity-70">{dict.templatesPreviewOwnLook}</p>
      <p className="mt-1 text-sm opacity-70">
        {dict.templatesPreviewNoGuests}{" "}
        {summary.rulesNotCarried > 0
          ? dict.templatesRulesLeft.replace("{count}", String(summary.rulesNotCarried))
          : dict.templatesRulesNone}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {applyHref ? (
          <a
            href={applyHref}
            className="btn-gold inline-block rounded-full px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewUse}
          </a>
        ) : (
          <button
            type="button"
            onClick={onApply}
            className="btn-gold rounded-full px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewUse}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewClose}
          </button>
        )}
      </div>
    </div>
  );
}
