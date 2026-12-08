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
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { translateKnownMessage } from "@/lib/i18n-client";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS } from "@/components/ui";
import { templateHallLine } from "@/lib/template-display";
import type { TemplateSnapshot, TemplateSummary } from "@/lib/templates";
import type { Dict } from "@/lib/i18n-client";

/**
 * Step 1 (integration round) — last-write-wins for template
 * selects. The ?template= pre-select and a row tap are two async
 * selects racing the same onSelect: a slow pre-select resolving
 * after a tap must not clobber the tap. The picker holds one of
 * these in a ref; each select takes the next sequence number, and
 * only the select holding the newest number may apply or report.
 * Exported so the guard itself is unit-testable without rendering
 * (see tests/template-apply-in-place.test.ts) — the rows are also
 * disabled={loadingOne} while a fetch is in flight, but a disabled
 * attribute is a UI guard, not a logic guard: the sequence is what
 * makes a stale resolution a no-op even when a tap gets through.
 */
export function createSelectSeq(): {
  next: () => number;
  isCurrent: (seq: number) => boolean;
} {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isCurrent(seq: number): boolean {
      return seq === current;
    },
  };
}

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
  // Step 1 (integration round): the name of every template this
  // picker fetched — the applied banner names the template, and a
  // ?template= pre-select of a secret-link template is not in the
  // account list, so the list cannot name it (see `selected` below).
  const [namesById, setNamesById] = useState<Record<string, string>>({});
  // Step 1 (integration round): last-write-wins between the
  // ?template= pre-select fetch and a row tap — only the newest
  // select may apply or report. A slow pre-select resolving after
  // a tap used to clobber the tap (only disabled={loadingOne}
  // guarded it, and the pre-select is not a row).
  const selectSeqRef = useRef(createSelectSeq());

  const fetchOne = useCallback(
    async (
      id: string,
      fromEvent: string | null,
      seq: number,
    ): Promise<TemplateSnapshot | null> => {
      const cached = cacheRef.current.get(id);
      if (cached) return cached;
      const current = () => selectSeqRef.current.isCurrent(seq);
      if (current()) {
        setLoadingOne(true);
        setOneError(null);
      }
      const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
      // The response status decides the error copy: an anonymous
      // 404 means "this template is private" — sign-in / host-link
      // guidance, never the generic error.
      let status = 0;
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
        status = res.status;
        if (!res.ok) throw new Error("template load failed");
        const data = (await res.json()) as {
          template?: { name?: string; snapshot?: TemplateSnapshot };
        };
        if (!data.template?.snapshot) throw new Error("template load failed");
        cacheRef.current.set(id, data.template.snapshot);
        const name = data.template.name;
        if (typeof name === "string" && name.length > 0) {
          setNamesById((prev) =>
            prev[id] ? prev : { ...prev, [id]: name },
          );
        }
        return data.template.snapshot;
      } catch (err) {
        if (current()) {
          setOneError(
            status === 404 && !signedIn
              ? dict.templatesNeedsSignIn
              : err instanceof Error
                ? translateKnownMessage(err.message, dict)
                : dict.error,
          );
        }
        return null;
      } finally {
        wait.done();
        if (current()) setLoadingOne(false);
      }
    },
    [dict, signedIn],
  );

  const select = useCallback(
    async (id: string, fromEvent: string | null) => {
      const seq = selectSeqRef.current.next();
      const snapshot = await fetchOne(id, fromEvent, seq);
      if (!selectSeqRef.current.isCurrent(seq)) return;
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
  // Step 1 (integration round): the applied banner must render for
  // ANY applied template — the old code only looked in the fetched
  // account list, so a ?template= pre-select of a secret-link
  // template (not in the list) filled the form silently, with no
  // banner and no Clear button. The name then comes from the fetch
  // that filled the form (namesById), and hall-less-ness from the
  // cached snapshot. The banner names the template either way; the
  // generic copy survives only as a fallback when no name is known.
  const selectedSnapshot = selectedId
    ? cacheRef.current.get(selectedId) ?? null
    : null;
  const selectedName =
    selected?.name ?? (selectedId ? namesById[selectedId] ?? null : null);
  const selectedNoHall = selected
    ? selected.venueName === null
    : selectedSnapshot
      ? selectedSnapshot.hall === null
      : false;

  return (
    <section className="mt-6 rounded-2xl border p-4" aria-label={dict.templatesPickTitle}>
      <h2 className="font-serif text-2xl font-semibold">{dict.templatesPickTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.templatesPickHint}</p>

      {!signedIn ? (
        <>
          <p className="mt-3 text-sm opacity-70">{dict.templatesPickSignIn}</p>
          {/* Step 1 (integration round, defect (a)): the box used to
              be inert when anonymous — the same bordered card as the
              interactive picker, but no action. It now offers a real
              sign-in action: templates live on /home once signed in. */}
          <Link
            href="/home"
            className="mt-3 inline-block rounded-full border px-4 py-2 text-sm font-bold"
          >
            {dict.accountSignIn}
          </Link>
        </>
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
      {selectedId && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">
            {selectedName
              ? (selectedNoHall
                  ? dict.templatesAppliedNoHallNamed
                  : dict.templatesAppliedNamed
                ).replace("{name}", selectedName)
              : selectedNoHall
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
