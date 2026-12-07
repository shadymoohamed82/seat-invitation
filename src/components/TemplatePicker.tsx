"use client";

/**
 * Template picker for the create flow (Template library, Variant 2).
 *
 * NEW FILE — the create-flow wiring is sequenced by the coordinator
 * (the door-mode worker owns the create-flow file right now): this
 * component only needs `onSelect(snapshot, id)` called with the full
 * snapshot, and the form fills its custom venue + meals + settings
 * from it. See the integration snippet in the coordinator's report.
 *
 * What it does:
 * - Lists the signed-in account's templates (GET /api/templates).
 *   Anonymous hosts see the sign-in line, not an error — templates
 *   are private, and an anonymous create flow has no library to show.
 *   The page resolves the session server-side and passes `signedIn`
 *   (the session cookie is httpOnly, so the client cannot read it);
 *   when it is false the list fetch is skipped entirely — an
 *   anonymous caller can only 401, and the failed request logs a
 *   console error on the page. Undefined = unknown (direct renders):
 *   fetch as before, with the 401 fallback below.
 * - Pre-selects ?template=<id>&fromEvent=<eventId> from the URL
 *   (the dashboard's "Use for a new event" link): the single
 *   template is fetched with the source event's host secret from
 *   this tab, so a secret-link host's template loads even though
 *   they have no account. If that fetch fails (new tab, secret
 *   gone), the picker says so and the account list still works —
 *   the failure is named, never silent.
 * - Selecting a template copies its SNAPSHOT into the form state
 *   (the form submits the snapshot data, not the template id), so
 *   deleting the template in another tab mid-flow cannot break a
 *   create already in progress.
 *
 * GUEST: nothing — the guest never sees this picker; they see the
 * invitation the filled-in event produces. HOST: one tap fills the
 * hall, meals and settings; only name + date stay new.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { translateKnownMessage } from "@/lib/i18n-client";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS } from "@/components/ui";
import { templateHallLine } from "@/lib/template-display";
import type { TemplateSnapshot, TemplateSummary } from "@/lib/templates";
import type { Dict } from "@/lib/i18n-client";

/**
 * One template row in the picker list (Phase 3, M6: exported so
 * tests can render it without the fetch). The markup is the row
 * the picker always rendered, unchanged — only the hall line comes
 * from templateHallLine now, so a hall-less template shows the
 * no-hall line ("No hall · no seats") instead of a venue name with
 * zero tables, and the picker and the dashboard list share the one
 * rendering.
 */
export function TemplatePickerRow({
  t,
  dict,
  selected,
  disabled,
  onSelect,
}: {
  t: TemplateSummary;
  dict: Dict;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(t.id)}
        disabled={disabled}
        aria-pressed={selected}
        className="w-full rounded-xl border p-3 text-left disabled:opacity-50"
        style={{
          borderColor: selected ? "#C9A227" : "#C9A22744",
          borderWidth: selected ? 2 : 1,
          background: selected ? "#C9A22714" : "transparent",
        }}
      >
        <span className="block font-bold">{t.name}</span>
        <span className="mt-0.5 block text-sm opacity-70">
          {templateHallLine(t, dict.templatesNoHall, dict.templatesTablesSeats)}
        </span>
        <span className="mt-0.5 block text-sm opacity-70">{t.meals.join(" · ")}</span>
        {t.rulesNotCarried > 0 && (
          <span className="mt-0.5 block text-sm opacity-70">
            {dict.templatesRulesLeft.replace("{count}", String(t.rulesNotCarried))}
          </span>
        )}
      </button>
    </li>
  );
}

export default function TemplatePicker({
  onSelect,
  selectedId,
  onClear,
  signedIn: signedInProp,
}: {
  /** Called with the full snapshot — the form fills from it. */
  onSelect: (snapshot: TemplateSnapshot, id: string) => void;
  selectedId: string | null;
  onClear: () => void;
  /**
   * Whether the visitor is signed in to a host account, resolved
   * server-side by /events/new. When false the account list fetch
   * is skipped entirely (an anonymous caller can only 401). When
   * true — or undefined (direct renders, unknown) — the list is
   * fetched as before, with the 401 fallback below for a session
   * that died between the page render and the mount.
   */
  signedIn?: boolean;
}) {
  const { dict } = useLang();
  const [templates, setTemplates] = useState<TemplateSummary[] | null>(null);
  const [signedIn, setSignedIn] = useState(signedInProp ?? true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingOne, setLoadingOne] = useState(false);
  const [oneError, setOneError] = useState<string | null>(null);
  const cacheRef = useRef(new Map<string, TemplateSnapshot>());
  const pickedFromUrlRef = useRef(false);

  const fetchOne = useCallback(
    async (id: string, fromEvent: string | null): Promise<TemplateSnapshot | null> => {
      const cached = cacheRef.current.get(id);
      if (cached) return cached;
      setLoadingOne(true);
      setOneError(null);
      const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
      try {
        const res = fromEvent
          ? await hostFetch(
              `/api/templates/${encodeURIComponent(id)}?eventId=${encodeURIComponent(fromEvent)}`,
              fromEvent,
              { signal: wait.signal },
            )
          : await fetch(`/api/templates/${encodeURIComponent(id)}`, {
              headers: csrfHeaders(),
              signal: wait.signal,
            });
        if (!res.ok) throw new Error("template load failed");
        const data = (await res.json()) as { template?: { snapshot?: TemplateSnapshot } };
        if (!data.template?.snapshot) throw new Error("template load failed");
        cacheRef.current.set(id, data.template.snapshot);
        return data.template.snapshot;
      } catch (err) {
        setOneError(
          err instanceof Error ? translateKnownMessage(err.message, dict) : dict.error,
        );
        return null;
      } finally {
        wait.done();
        setLoadingOne(false);
      }
    },
    [dict],
  );

  const select = useCallback(
    async (id: string, fromEvent: string | null) => {
      const snapshot = await fetchOne(id, fromEvent);
      if (snapshot) onSelect(snapshot, id);
    },
    [fetchOne, onSelect],
  );

  useEffect(() => {
    // Anonymous visitors have no template library — never fire the
    // list fetch for them (it can only 401, and the failed request
    // logs a console error on the page). The sign-in line below is
    // the whole picker for them; the ?template= pre-select in the
    // next effect still runs for secret-link hosts.
    if (signedInProp === false) return;
    let cancelled = false;
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    (async () => {
      try {
        const res = await fetch(`/api/templates`, {
          headers: csrfHeaders(),
          signal: wait.signal,
        });
        if (res.status === 401) {
          if (!cancelled) setSignedIn(false);
          return;
        }
        if (!res.ok) throw new Error("templates load failed");
        const data = (await res.json()) as { templates?: TemplateSummary[] };
        if (!cancelled) setTemplates(data.templates ?? []);
      } catch {
        if (!cancelled) setLoadError(dict.templatesLoadError);
      } finally {
        wait.done();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dict.templatesLoadError, signedInProp]);

  // Pre-select from the dashboard's "Use for a new event" link, once.
  useEffect(() => {
    if (pickedFromUrlRef.current) return;
    pickedFromUrlRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const templateId = params.get("template");
    if (!templateId) return;
    select(templateId, params.get("fromEvent"));
  }, [select]);

  const selected = selectedId
    ? (templates ?? []).find((t) => t.id === selectedId) ?? null
    : null;

  return (
    <section className="mt-6 rounded-2xl border p-4" aria-label={dict.templatesPickTitle}>
      <h2 className="font-serif text-2xl font-semibold">{dict.templatesPickTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.templatesPickHint}</p>

      {!signedIn ? (
        <p className="mt-3 text-sm opacity-70">{dict.templatesPickSignIn}</p>
      ) : loadError ? (
        <p role="alert" className="mt-3 text-sm font-semibold">
          {loadError}
        </p>
      ) : templates === null ? (
        <p className="mt-3 text-sm opacity-70">{dict.loading}</p>
      ) : templates.length === 0 ? (
        <p className="mt-3 text-sm opacity-70">{dict.templatesPickNone}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {templates.map((t) => (
            <TemplatePickerRow
              key={t.id}
              t={t}
              dict={dict}
              selected={t.id === selectedId}
              disabled={loadingOne}
              onSelect={(id) => select(id, null)}
            />
          ))}
        </ul>
      )}

      {oneError && (
        <p role="alert" className="mt-2 text-sm font-semibold">
          {oneError}
        </p>
      )}
      {selected && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">
            {selected.venueName === null
              ? dict.templatesAppliedNoHall
              : dict.templatesApplied}
          </p>
          <button
            type="button"
            onClick={onClear}
            className="rounded-full border px-4 py-2 text-sm font-bold"
          >
            {dict.templatesCancel}
          </button>
        </div>
      )}
    </section>
  );
}
