"use client";

/**
 * Event templates on the host dashboard (Template library, Variant 2).
 *
 * Two jobs, one section:
 * 1. "Save this event as a template" — one tap + a name. Only the
 *    setup is saved (hall + meals + settings + rules-as-counts);
 *    guests, dates, secrets, PINs and deadlines never leave the
 *    event (see src/lib/templates.ts).
 * 2. The host's templates, with rename (two-tap), delete (two-tap
 *    confirm — events already made from a template are unaffected)
 *    and "Use for a new event", which opens the create flow with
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
import { translateKnownMessage } from "@/lib/i18n-client";
import { hostFetch } from "@/lib/host-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS, SAVE_TIMEOUT_MS } from "@/components/ui";
import type { TemplateSummary } from "@/lib/templates";
import type { VenueTheme } from "@/lib/types";

export default function TemplatesSection({
  eventId,
  theme,
}: {
  eventId: string;
  theme: VenueTheme;
}) {
  const { dict } = useLang();
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/templates?eventId=${encodeURIComponent(eventId)}`,
        eventId,
        { signal: wait.signal },
      );
      if (!res.ok) throw new Error("templates load failed");
      const data = (await res.json()) as { templates?: TemplateSummary[] };
      if (mountedRef.current) setTemplates(data.templates ?? []);
    } catch {
      if (mountedRef.current) setLoadError(dict.templatesLoadError);
    } finally {
      wait.done();
      if (mountedRef.current) setLoading(false);
    }
  }, [dict.templatesLoadError, eventId]);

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
      setName("");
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

  async function renameTemplate(id: string) {
    if (!renameName.trim() || busyId) return;
    setBusyId(id);
    setActionError(null);
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(`/api/templates/${encodeURIComponent(id)}`, eventId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameName.trim(), eventId }),
        signal: wait.signal,
      });
      if (!res.ok) throw new Error(await readError(res));
      setRenamingId(null);
      await load();
    } catch (err) {
      setActionError(
        err instanceof Error ? translateKnownMessage(err.message, dict) : dict.error,
      );
    } finally {
      wait.done();
      setBusyId(null);
    }
  }

  async function deleteTemplate(id: string) {
    if (busyId) return;
    setBusyId(id);
    setActionError(null);
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(
        `/api/templates/${encodeURIComponent(id)}?eventId=${encodeURIComponent(eventId)}`,
        eventId,
        { method: "DELETE", signal: wait.signal },
      );
      if (!res.ok) throw new Error(await readError(res));
      setConfirmDeleteId(null);
      await load();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? translateKnownMessage(err.message, dict)
          : dict.templatesDeleteError,
      );
    } finally {
      wait.done();
      setBusyId(null);
    }
  }

  return (
    <section
      className="mt-6 rounded-2xl border p-4"
      style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
    >
      <h2 className="font-serif text-2xl font-semibold">{dict.templatesTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.templatesIntro}</p>

      <h3 className="mt-4 text-sm font-bold">{dict.templatesSaveTitle}</h3>
      <p className="mt-1 text-sm opacity-70">{dict.templatesSaveHint}</p>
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
          className="min-w-0 flex-1 rounded-full border px-4 py-2.5 text-sm"
          style={{ borderColor: `${theme.gold}66`, background: "transparent", color: theme.ink }}
        />
        <button
          type="button"
          onClick={saveTemplate}
          disabled={!name.trim() || saving}
          className="rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
          style={{ background: theme.gold, color: "#2A1D13" }}
        >
          {saving ? dict.loading : dict.templatesSaveButton}
        </button>
      </div>
      {saveError && (
        <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: theme.burgundy }}>
          {saveError}
        </p>
      )}
      {savedNote && !saveError && (
        <p className="mt-2 text-sm font-semibold" style={{ color: theme.goldDeep }}>
          {dict.templatesSaved}
        </p>
      )}

      <div className="mt-4">
        {loading ? (
          <p className="text-sm opacity-70">{dict.loading}</p>
        ) : loadError ? (
          <p role="alert" className="text-sm font-semibold" style={{ color: theme.burgundy }}>
            {loadError}{" "}
            <button type="button" onClick={load} className="underline">
              {dict.tryAgain}
            </button>
          </p>
        ) : templates.length === 0 ? (
          <p className="text-sm opacity-70">{dict.templatesEmpty}</p>
        ) : (
          <ul className="space-y-3">
            {templates.map((t) => (
              <li
                key={t.id}
                className="rounded-xl border p-3"
                style={{ borderColor: `${theme.gold}44` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{t.name}</p>
                    <p className="mt-0.5 text-sm opacity-70">
                      {t.venueName} ·{" "}
                      {dict.templatesTablesSeats
                        .replace("{tables}", String(t.tables))
                        .replace("{seats}", String(t.seats))}
                    </p>
                    <p className="mt-0.5 text-sm opacity-70">
                      {t.meals.join(" · ")}
                      {t.rulesNotCarried > 0
                        ? ` · ${dict.templatesRulesLeft.replace("{count}", String(t.rulesNotCarried))}`
                        : ` · ${dict.templatesRulesNone}`}
                    </p>
                    {t.sourceEventId === eventId && (
                      <p className="mt-0.5 text-xs opacity-60">{dict.templatesFromEvent}</p>
                    )}
                  </div>
                </div>
                {renamingId === t.id ? (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={renameName}
                      onChange={(e) => setRenameName(e.target.value)}
                      maxLength={120}
                      aria-label={dict.templateNameLabel}
                      className="min-w-0 flex-1 rounded-full border px-4 py-2 text-sm"
                      style={{ borderColor: `${theme.gold}66`, background: "transparent", color: theme.ink }}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => renameTemplate(t.id)}
                        disabled={!renameName.trim() || busyId === t.id}
                        className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
                        style={{ background: theme.gold, color: "#2A1D13" }}
                      >
                        {busyId === t.id ? dict.loading : dict.templatesSaveName}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="rounded-full border px-4 py-2 text-sm font-bold"
                        style={{ borderColor: `${theme.gold}66` }}
                      >
                        {dict.templatesCancel}
                      </button>
                    </div>
                  </div>
                ) : confirmDeleteId === t.id ? (
                  <div className="mt-2">
                    <p className="text-sm font-semibold">{dict.templatesDeleteConfirm}</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => deleteTemplate(t.id)}
                        disabled={busyId === t.id}
                        className="rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
                        style={{ background: theme.burgundy, color: "#FFF6E8" }}
                      >
                        {busyId === t.id ? dict.loading : dict.templatesDeleteYes}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full border px-4 py-2 text-sm font-bold"
                        style={{ borderColor: `${theme.gold}66` }}
                      >
                        {dict.templatesCancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a
                      href={`/events/new?template=${encodeURIComponent(t.id)}&fromEvent=${encodeURIComponent(eventId)}`}
                      className="rounded-full px-4 py-2 text-sm font-bold"
                      style={{ background: theme.gold, color: "#2A1D13" }}
                    >
                      {dict.templatesUse}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(t.id);
                        setRenameName(t.name);
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-full border px-4 py-2 text-sm font-bold"
                      style={{ borderColor: `${theme.gold}66` }}
                    >
                      {dict.templatesRename}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(t.id);
                        setRenamingId(null);
                      }}
                      className="rounded-full border px-4 py-2 text-sm font-bold"
                      style={{ borderColor: `${theme.gold}66` }}
                    >
                      {dict.templatesDelete}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {actionError && (
          <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: theme.burgundy }}>
            {actionError}
          </p>
        )}
      </div>
    </section>
  );
}
