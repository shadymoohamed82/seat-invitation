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
import {
  templateHallLine,
  templatePreviewRows,
} from "@/lib/shared/template-display";
import type {
  TemplateSnapshot,
  TemplateSummary,
} from "@/lib/shared/template-types";
import type { Dict, Lang } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { hallIdentity } from "@/lib/shared/hall-identity";
import { OCCASION_WORLDS, type WorldKey } from "@/lib/shared/occasion-worlds";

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
  // R2-2: a built-in hall in a template snapshot renders under its
  // registry identity (name line + twin colours), not the theme
  // cloned into the snapshot when it was saved. Custom halls keep
  // their snapshot theme — that is their own identity.
  const hallTheme = hall
    ? hallIdentity(
        { id: hall.venueId, name: hall.venueName, theme: hall.theme, isCustom: hall.isCustom },
        lang,
      ).theme
    : null;
  const seatingOff = hall?.seatingOff === true;
  // The look the new event gets: an explicit theme override wins
  // over the hall's own theme; a hall-less template with no
  // override brings no look at all (the section hides).
  const look: VenueTheme | null = snapshot.themeOverride ?? hall?.theme ?? null;
  const rows = templatePreviewRows(snapshot, dict, lang);
  return (
    <div
      className="mt-3 rounded-xl border p-3"
      style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
    >
      <h4 className="text-sm font-bold">{dict.templatesPreviewTitle}</h4>
      {displayDesc && (
        <p className="chrome-ink-2 mt-0.5 text-sm">{displayDesc}</p>
      )}
      {hall && (
        <div className="mt-3">
          <p className="text-sm font-bold">{dict.templatesPreviewHall}</p>
          <p className="chrome-ink-2 mt-0.5 text-sm">
            {templateHallLine(summary, dict, lang)}
          </p>
          <div
            className="mt-2 overflow-hidden rounded-xl"
            style={{ background: hallTheme!.bg }}
          >
            <SeatMap
              tables={layoutTablesToPreview(hall.layout)}
              theme={hallTheme!}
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
                style={{ background: color, borderColor: "var(--chrome-line)" }}
              />
            ))}
          </div>
        </div>
      )}
      {/* Coherence36: a hall-less template (every launch
          occasion starter) previously previewed as a settings
          list only — no invitation at all, while Studio and the
          public catalogue show its world. Depict the SAME world
          the studio picker and guest ceremony render
          (OCCASION_WORLDS palette + eyebrow/invite copy), so
          "template" is one identity everywhere. Settings stay
          below as the honest setup truth. */}
      {!hall && snapshot.eventType && snapshot.eventType in OCCASION_WORLDS && (() => {
        const world = OCCASION_WORLDS[snapshot.eventType as WorldKey];
        return (
          <div data-template-world={world.key}
            className="mt-3 rounded-xl border px-4 py-5 text-center"
            style={{ background: world.palette.ground, color: world.palette.ink, borderColor: world.palette.soft }}>
            <p className="text-[11px] font-bold uppercase tracking-widest"
              style={{ color: world.palette.accent }}>
              {dict[world.eyebrowKey]}
            </p>
            <p className="mt-2 text-base font-semibold leading-relaxed">
              {dict[world.inviteKey]}
            </p>
            <p className="mt-1 text-sm" style={{ color: world.palette.muted }}>
              {dict[world.venueKey]}
            </p>
          </div>
        );
      })()}
      <div className="mt-3">
        <p className="text-sm font-bold">{dict.templatesPreviewSettings}</p>
        <dl className="mt-1 space-y-1">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 text-sm">
              <dt className="chrome-ink-2">{label}</dt>
              <dd className="text-end font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {/* Details Wave 1: only claim a saved look when the
          template actually brings one (hall-less starters don't). */}
      {look && (
        <p className="chrome-ink-2 mt-3 text-sm">{dict.templatesPreviewOwnLook}</p>
      )}
      <p className="chrome-ink-2 mt-1 text-sm">
        {dict.templatesPreviewNoGuests}{" "}
        {summary.rulesNotCarried > 0
          ? dict.templatesRulesLeft.replace("{count}", String(summary.rulesNotCarried))
          : dict.templatesRulesNone}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {applyHref ? (
          <a
            href={applyHref}
            className="btn-primary inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewUse}
          </a>
        ) : (
          <button
            type="button"
            onClick={onApply}
            className="btn-primary inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewUse}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
          >
            {dict.templatesPreviewClose}
          </button>
        )}
      </div>
    </div>
  );
}
