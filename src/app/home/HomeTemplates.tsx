"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { homeTemplateUseHref } from "@/lib/shared/template-display";
import { csrfHeaders } from "@/lib/host-client";
import {
  startWaitTimeout, LOAD_TIMEOUT_MS, SAVE_TIMEOUT_MS, LoadFailedNotice,
} from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { filterTemplateSummaries, isDuplicateTemplateName } from "@/lib/shared/template-display";
import { TemplateListFilter, TemplateRowContent } from "@/components/TemplateRow";
import { TemplateManageActions } from "@/components/TemplateManageActions";
import TemplatePreview from "@/components/TemplatePreview";
import { SeatMap } from "@/components/SeatMap";
import { expandTablePreviews } from "@/lib/shared/table-preview";
import type { HomeVenueMap } from "./organizer-home";
import { translateKnownMessage, type Dict, Lang } from "@/lib/i18n-client";
import type { TemplateSnapshot, TemplateSummary } from "@/features/templates";

/**
 * "My templates" on the Organizer Home (Phase 4, O3).
 *
 * The signed-in account's own templates, surfaced — and, since
 * Step 6 (integration round, E P6), MANAGED — here: each row is
 * the ONE shared rendering (TemplateRowContent — hall line, meals,
 * rules note, created date + source-event name), with the shared
 * rename/delete two-tap controls (TemplateManageActions, through
 * the account session — the home lists the account's own rows, so
 * no source-event secret is needed) and an inline preview
 * (TemplatePreview — "What's inside"). "Use for a new event"
 * links to the EXISTING creation flow with the template
 * pre-loaded (?template=<id>).
 *
 * Rendered only when the account has at least one template: an
 * empty section would be a dead end — the creation flow's picker
 * already explains templates to a host with none. The demo can
 * never be templated, so no demo row can ever appear here.
 */
export default function HomeTemplates({
  templates: initialTemplates,
  dict,
  lang,
  venueMaps = {},
}: {
  templates: TemplateSummary[];
  dict: Dict;
  /** Step 5 (D4 follow-up): the current language, for the venue
   * name in the hall line. */
  lang: Lang;
  /**
   * Step 7 (integration round, F P3): the page's scoped venue
   * maps — a row whose template has a hall shows its mini twin
   * above the row content, so the hall being reused is visible
   * at the moment of choice (the expanded preview already showed
   * it; the row itself did not). Hall-less templates, and
   * templates whose venue row is gone, show no map.
   */
  venueMaps?: Record<string, HomeVenueMap>;
}) {
  // Step 6 (E P6): the list lives in state so a rename/delete on
  // this page refreshes it in place, without a full page reload.
  const [templates, setTemplates] = useState<TemplateSummary[]>(initialTemplates);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);
  // A reload that fails keeps the known list on screen AND says so
  // (LoadFailedNotice + Try again below) — the stale list never
  // presents as fresh, and a malformed answer never wipes it into
  // "no templates".
  const [reloadFailed, setReloadFailed] = useState(false);
  const [reloadBusy, setReloadBusy] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const previewCacheRef = useRef(new Map<string, TemplateSnapshot>());

  // The server renders with fresh templates on every navigation;
  // keep the local list in step when the parent passes a new one.
  useEffect(() => {
    setTemplates(initialTemplates);
  }, [initialTemplates]);

  async function readError(res: Response): Promise<string> {
    try {
      const data = (await res.json()) as { error?: string };
      return typeof data.error === "string"
        ? translateKnownMessage(data.error, dict) : `${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`;
    } catch {
      return `${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`;
    }
  }

  // The home lists the account's own rows — rename/delete go
  // through the account session (loadVisibleTemplate's owner
  // branch), with CSRF like every other account mutation. The
  // list is re-fetched after a change so the row shows the new
  // name (and the source names stay attached).
  async function reload() {
    setReloadBusy(true);
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/templates`, {
        headers: csrfHeaders(),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error("templates load failed");
      const data = (await res.json()) as { templates?: TemplateSummary[] };
      // A 200 without the list is a failed load, not an empty
      // library — never wipe known rows into "no templates".
      if (!Array.isArray(data.templates)) {
        throw new Error("templates load failed");
      }
      setTemplates(data.templates);
      setReloadFailed(false);
    } catch {
      // Keep the known list (the rename/delete itself already
      // reported through the manage controls when IT failed), but
      // name the stale state and offer the same reload in place.
      setReloadFailed(true);
    } finally {
      wait.done();
      setReloadBusy(false);
    }
  }

  async function renameTemplate(id: string, newName: string) {
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = (await res.json().catch(() => null)) as
        { template?: unknown } | null;
      if (!data?.template || typeof data.template !== "object") {
        throw new Error(`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`);
      }
    } finally {
      wait.done();
    }
  }

  async function deleteTemplate(id: string) {
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: csrfHeaders(),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = (await res.json().catch(() => null)) as
        { deleted?: unknown } | null;
      if (data?.deleted !== true) throw new Error(`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`);
    } finally {
      wait.done();
    }
  }

  const loadPreview = useCallback(
    async (id: string) => {
      if (previewCacheRef.current.get(id)) return;
      setPreviewLoadingId(id);
      setPreviewErrorId(null);
      const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
      try {
        const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
          headers: csrfHeaders(),
          signal: wait.signal,
        });
        if (!res.ok) throw new Error("template load failed");
        const data = (await res.json()) as {
          template?: { snapshot?: TemplateSnapshot };
        };
        if (!data.template?.snapshot ||
            typeof data.template.snapshot !== "object" ||
            Array.isArray(data.template.snapshot)) {
          throw new Error("template load failed");
        }
        previewCacheRef.current.set(id, data.template.snapshot);
      } catch {
        // The one load-failure shape (EN/AR) + Try again re-running
        // this preview — never the raw internal error string.
        setPreviewErrorId(id);
      } finally {
        wait.done();
        setPreviewLoadingId(null);
      }
    },
    [],
  );

  function togglePreview(id: string) {
    setPreviewErrorId(null);
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    void loadPreview(id);
  }

  // Empty hides the section (the picker teaches templates) — but a
  // failed reload is not empty, so its notice stays reachable.
  if (templates.length === 0 && !reloadFailed) return null;
  const visibleTemplates = filterTemplateSummaries(templates, filterQuery);
  return (
    <section aria-label={dict.homeTemplatesTitle}>
      <p className="text-sm leading-relaxed chrome-ink-2">
        {dict.homeTemplatesWhat}
      </p>
      {reloadFailed && (
        <LoadFailedNotice
          onRetry={() => void reload()}
          retryBusy={reloadBusy}
        />
      )}
      {templates.length > 5 && (
        <TemplateListFilter
          query={filterQuery}
          onQuery={setFilterQuery}
          dict={dict}
        />
      )}
      {templates.length > 0 && visibleTemplates.length === 0 && (
        <p className="mt-4 text-sm chrome-ink-2">{dict.doorSearchNoResults}</p>
      )}
      <ul className="mt-4 space-y-3">
        {visibleTemplates.map((t) => {
          const snapshot = previewCacheRef.current.get(t.id) ?? null;
          const useHref = homeTemplateUseHref(t.id);
          const layout = t.venueId ? venueMaps[t.venueId] : undefined;
          return (
            <li
              key={t.id}
              className="rounded-2xl border p-4"
              style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
            >
              {layout && (
                <div
                  className="mb-3 overflow-hidden rounded-xl"
                  style={{ background: layout.theme.bg }}
                >
                  <SeatMap
                    tables={expandTablePreviews(layout.tables)}
                    theme={layout.theme}
                    features={layout.features}
                    compact
                    showLegend={false}
                  />
                </div>
              )}
              <TemplateRowContent t={t} dict={dict} lang={lang} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={useHref}
                  className="inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
                  style={{ borderColor: "color-mix(in srgb, var(--scene-blue) 22%, var(--chrome-line))" }}
                >
                  {dict.templatesUse}
                </Link>
                <button
                  type="button"
                  onClick={() => togglePreview(t.id)}
                  aria-expanded={expandedId === t.id}
                  className="btn-secondary inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
                >
                  {dict.templatesPreviewTitle}
                </button>
              </div>
              {expandedId === t.id &&
                (snapshot ? (
                  <TemplatePreview
                    snapshot={snapshot}
                    summary={t}
                    dict={dict}
                    lang={lang}
                    applyHref={useHref}
                    onClose={() => setExpandedId(null)}
                  />
                ) : previewLoadingId === t.id ? (
                  <DelayedLoading><SkeletonRows rows={1} label={dict.nightBeingSet} className="mt-2" /></DelayedLoading>
                ) : previewErrorId === t.id ? (
                  <LoadFailedNotice
                    onRetry={() => void loadPreview(t.id)}
                    retryBusy={previewLoadingId === t.id}
                  />
                ) : null)}
              <TemplateManageActions
                t={t}
                dict={dict}
                onRename={(newName) => renameTemplate(t.id, newName)}
                onDelete={() => deleteTemplate(t.id)}
                onChanged={reload}
                isDuplicateName={(candidate) =>
                  isDuplicateTemplateName(templates, candidate, t.id)
                }
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
