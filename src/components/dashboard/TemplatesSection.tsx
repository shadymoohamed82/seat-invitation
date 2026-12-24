"use client";

/**
 * Event templates on the host dashboard (Template library, Variant 2).
 *
 * Two jobs, one section:
 * 1. "Save this event as a template" — one tap + a name. Only the
 *    setup is saved (hall + meals + settings + rules-as-counts);
 *    guests, dates, secrets, PINs and deadlines never leave the
 *    event (see src/features/templates/templates.ts). Step 6 (E P7): the name
 *    input is pre-filled with the event's name (editable) — the
 *    host no longer has to invent a name every time — and saving
 *    under a name the library already has warns, never blocks.
 * 2. The host's templates, with the ONE shared row rendering
 *    (TemplateRowContent), the shared rename/delete two-tap
 *    controls (TemplateManageActions), an inline preview
 *    (TemplatePreview — "What's inside") and "Use for a new
 *    event", which opens the create flow with
 *    ?template=<id>&fromEvent=<this event> so the picker there can
 *    load that one template even for a secret-link host (whose
 *    templates live under the source event, not an account).
 *
 * GUEST: nothing here reaches a guest — no invitation, map or entry
 * card changes. HOST: next year's setup starts from a name.
 * SHADY (operator): his house templates are the same list, under his
 * account; the section never sends anything anywhere.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { DEMO_EVENT_ID_UI, translateKnownMessage } from "@/lib/i18n-client";
import { hostFetch } from "@/lib/host-client";
import {
  startWaitTimeout, LOAD_TIMEOUT_MS, SAVE_TIMEOUT_MS, LoadFailedNotice,
} from "@/components/ui";
import { DelayedLoading, PendingHairline, SkeletonRows } from "@/components/shared/loading";
import type { TemplateSnapshot, TemplateSummary } from "@/lib/shared/template-types";
import { filterTemplateSummaries, isDuplicateTemplateName } from "@/lib/shared/template-display";
import { TemplateListFilter, TemplateRowContent } from "@/components/TemplateRow";
import { TemplateManageActions } from "@/components/TemplateManageActions";
import TemplatePreview from "@/components/TemplatePreview";
import type { VenueTheme } from "@/lib/types";

export default function TemplatesSection({
  eventId,
  eventName,
  theme,
}: {
  eventId: string;
  /**
   * Step 6 (E P7): the event's name is the suggested template
   * name — the input starts with it, editable, so the host does
   * not invent a name every time.
   */
  eventName: string;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  // Wave 1 slice 3: the demo can never be the source of a private
  // template (POST /api/templates refuses it with 400). Say so inline,
  // before any tap, instead of inviting a save that always fails.
  const isDemo = eventId === DEMO_EVENT_ID_UI;
  // Null until the first load lands: a failed first load is not
  // the empty library, and a failed refresh retains the known
  // list with the failure named (LoadFailedNotice below) instead
  // of hiding it behind skeleton/error.
  const [templates, setTemplates] = useState<TemplateSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState(eventName);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  // Step 6 (E P4/E P7): the expanded preview (one row at a time)
  // and the list filter (shown once the list exceeds ~5 rows).
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const previewCacheRef = useRef(new Map<string, TemplateSnapshot>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/templates?eventId=${encodeURIComponent(eventId)}`,
        eventId,
        { signal: wait.signal },
      );
      if (!res.ok) throw new Error("templates load failed");
      const data = (await res.json()) as { templates?: TemplateSummary[] };
      // A 200 without the list is a failed load, not an empty
      // library — never wipe known rows into "no templates".
      if (!Array.isArray(data.templates)) {
        throw new Error("templates load failed");
      }
      if (mountedRef.current) {
        setTemplates(data.templates);
        setLoadFailed(false);
      }
    } catch {
      // Keep the known list; the notice below names the stale
      // state and offers this same load in place. The failure
      // flag stays up through a retry until one lands.
      if (mountedRef.current) setLoadFailed(true);
    } finally {
      wait.done();
      if (mountedRef.current) setLoading(false);
    }
    // `lang` keeps the existing refetch-on-language-switch; the
    // retained-list rule above is what makes that refresh safe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function readError(res: Response): Promise<string> {
    try {
      const data = (await res.json()) as { error?: string };
      return data.error ?? dict.error;
    } catch {
      return dict.error;
    }
  }

  // Step 6 (E P7): warn (never block) when the name is already in
  // the library — the host may still save it; telling two
  // same-named templates apart is the only cost, and the warn line
  // says so in plain words.
  const duplicateWarn =
    name.trim().length > 0 &&
    isDuplicateTemplateName(templates ?? [], name.trim());

  async function saveTemplate() {
    if (!name.trim() || saving) return;
    setSaving(true);
    setSaveError(null);
    setSavedNote(false);
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(`/api/templates`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, name: name.trim() }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(await readError(res));
      // The suggestion stands for the next save too — the host
      // edits it again if the next template wants another name.
      setName(eventName);
      setSavedNote(true);
      await load();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? translateKnownMessage(err.message, dict)
          : dict.templatesSaveError,
      );
    } finally {
      wait.done();
      setSaving(false);
    }
  }

  async function renameTemplate(id: string, newName: string) {
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(`/api/templates/${encodeURIComponent(id)}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName, eventId }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(await readError(res));
    } finally {
      wait.done();
    }
  }

  async function deleteTemplate(id: string) {
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/templates/${encodeURIComponent(id)}?eventId=${encodeURIComponent(eventId)}`,
        eventId,
        { method: "DELETE", signal: wait.signal },
      );
      if (!res.ok) throw new Error(await readError(res));
    } finally {
      wait.done();
    }
  }

  // Step 6 (E P4): the preview snapshot, fetched with the source
  // event's host secret — the same gate the list itself uses, so a
  // secret-link host previews exactly the templates they can see.
  async function loadPreview(id: string) {
    if (previewCacheRef.current.get(id)) return;
    setPreviewLoadingId(id);
    setPreviewErrorId(null);
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/templates/${encodeURIComponent(id)}?eventId=${encodeURIComponent(eventId)}`,
        eventId,
        { signal: wait.signal },
      );
      if (!res.ok) throw new Error("template load failed");
      const data = (await res.json()) as {
        template?: { snapshot?: TemplateSnapshot };
      };
      if (!data.template?.snapshot) throw new Error("template load failed");
      previewCacheRef.current.set(id, data.template.snapshot);
    } catch {
      // The one load-failure shape (EN/AR) + Try again re-running
      // this preview — never the raw internal error string.
      setPreviewErrorId(id);
    } finally {
      wait.done();
      setPreviewLoadingId(null);
    }
  }

  function togglePreview(id: string) {
    setPreviewErrorId(null);
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    void loadPreview(id);
  }

  const visibleTemplates = filterTemplateSummaries(templates ?? [], filterQuery);
  const manageStyles = {
    primary: { background: theme.gold, color: "var(--ink-on-gold)" },
    danger: { background: theme.burgundy, color: "var(--ivory-on-burgundy)" },
    outline: {
      borderColor: `${theme.gold}66`,
      color: "var(--chrome-ink)",
      background: "transparent",
    },
  };

  return (
    <section
      className="card-admin mt-6 p-4"
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.templatesTitle}</h2>
      <p className="mt-1 text-sm chrome-ink-2">{dict.templatesIntro}</p>

      <h3 className="mt-4 text-sm font-bold">{dict.templatesSaveTitle}</h3>
      <p className="mt-1 text-sm chrome-ink-2">{dict.templatesSaveHint}</p>
      {isDemo && (
        <p
          id="template-demo-refusal"
          className="mt-2 text-sm font-semibold"
          style={{ color: theme.burgundy }}
        >
          {dict.templatesDemoRefusal}
        </p>
      )}
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="template-name">
          {dict.templateNameLabel}
        </label>
        <input
          id="template-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={dict.templateNamePlaceholder}
          maxLength={120}
          disabled={isDemo}
          aria-describedby={isDemo ? "template-demo-refusal" : undefined}
          className="min-w-0 flex-1 rounded-full border px-4 py-2.5 text-sm disabled:opacity-50"
          style={{ borderColor: `${theme.gold}66`, background: "transparent", color: "var(--chrome-ink)" }}
        />
        <button
          type="button"
          onClick={saveTemplate}
          disabled={isDemo || !name.trim() || saving}
          aria-describedby={isDemo ? "template-demo-refusal" : undefined}
          aria-busy={saving}
          className="relative overflow-hidden rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
          style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
        >
          {dict.templatesSaveButton}
          {saving && <PendingHairline />}
        </button>
      </div>
      {duplicateWarn && (
        <p className="mt-2 text-sm font-semibold">
          {dict.templatesDuplicateNameWarn.replace("{name}", name.trim())}
        </p>
      )}
      {saveError && (
        <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: theme.burgundy }}>
          {saveError}
        </p>
      )}
      {savedNote && !saveError && (
        <p className="mt-2 text-sm font-semibold" style={{ color: "var(--chrome-accent-strong)" }}>
          {dict.templatesSaved}
        </p>
      )}

      <div className="mt-4">
        {loadFailed && (
          <LoadFailedNotice onRetry={() => void load()} retryBusy={loading} />
        )}
        {templates === null ? (
          loadFailed ? null : (
            <DelayedLoading><SkeletonRows rows={3} label={dict.nightBeingSet} /></DelayedLoading>
          )
        ) : templates.length === 0 ? (
          <p className="text-sm chrome-ink-2">{dict.templatesEmpty}</p>
        ) : (
          <>
            {templates.length > 5 && (
              <TemplateListFilter
                query={filterQuery}
                onQuery={setFilterQuery}
                dict={dict}
              />
            )}
            <ul className="mt-2 space-y-3">
              {visibleTemplates.map((t) => {
                const snapshot = previewCacheRef.current.get(t.id) ?? null;
                const useHref = `/events/new?template=${encodeURIComponent(t.id)}&fromEvent=${encodeURIComponent(eventId)}`;
                return (
                  <li
                    key={t.id}
                    className="rounded-xl border p-3"
                    style={{ borderColor: `${theme.gold}44` }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <TemplateRowContent t={t} dict={dict} lang={lang} />
                        {t.sourceEventId === eventId && (
                          <p className="mt-0.5 text-xs chrome-ink-3">{dict.templatesFromEvent}</p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <a
                        href={useHref}
                        className="rounded-full px-4 py-2 text-sm font-bold"
                        style={{ background: theme.gold, color: "var(--ink-on-gold)" }}
                      >
                        {dict.templatesUse}
                      </a>
                      <button
                        type="button"
                        onClick={() => togglePreview(t.id)}
                        aria-expanded={expandedId === t.id}
                        className="rounded-full border px-4 py-2 text-sm font-bold"
                        style={{ borderColor: `${theme.gold}66` }}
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
                      onChanged={load}
                      isDuplicateName={(candidate) =>
                        isDuplicateTemplateName(templates ?? [], candidate, t.id)
                      }
                      buttonStyles={manageStyles}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
