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
 * - Lists the signed-in account's templates (GET /api/templates)
 *   plus the four public starter templates (GET
 *   /api/templates?builtins=1), rendered above the owned rows.
 *   Anonymous visitors see the starters — the gallery replaces the
 *   old dead sign-in line — with the sign-in action below as the
 *   path to their own templates. The page resolves the session
 *   server-side and passes `signedIn` (the session cookie is
 *   httpOnly, so the client cannot read it); a dead session still
 *   falls back to the signed-out view below.
 * - Pre-selects ?template=<id>&fromEvent=<eventId> from the URL
 *   (the dashboard's "Use for a new event" link): the single
 *   template is fetched with the source event's host secret from
 *   this tab, so a secret-link host's template loads even though
 *   they have no account. If that fetch fails (new tab, secret
 *   gone), the picker says so and the account list still works —
 *   the failure is named, never silent.
 * - Step 6 (integration round, E P4): tapping a row EXPANDS an
 *   inline preview (TemplatePreview — hall mini-map, the look it
 *   brings, the full settings list, what is NOT carried) instead
 *   of applying blind. Apply is a second, explicit tap — "Use this
 *   setup" inside the preview. The ?template= pre-select still
 *   applies directly: it is an explicit navigation from a "Use"
 *   link, not a browse tap.
 * - Selecting a template copies its SNAPSHOT into the form state
 *   (the form submits the snapshot data, not the template id), so
 *   deleting the template in another tab mid-flow cannot break a
 *   create already in progress.
 *
 * GUEST: nothing — the guest never sees this picker; they see the
 * invitation the filled-in event produces. HOST: one tap previews
 * the hall, meals and settings; a second tap fills the form; only
 * name + date stay new.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { translateKnownMessage } from "@/lib/i18n-client";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import { startWaitTimeout, LOAD_TIMEOUT_MS } from "@/components/ui";
import { filterTemplateSummaries } from "@/lib/template-display";
import { TemplateListFilter, TemplateRowContent } from "@/components/TemplateRow";
import TemplatePreview from "@/components/TemplatePreview";
import { SeatMap } from "@/components/SeatMap";
import { expandTablePreviews } from "@/components/new-event/tablePreview";
import type { HallFeature } from "@/lib/layout";
import type { TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import type {
  BuiltinTemplateKey,
  TemplateSnapshot,
  TemplateSummary,
} from "@/lib/templates";
import type { Dict, Lang } from "@/lib/i18n-client";

/**
 * Step 5 (integration round, D3) — the starter-template id scheme.
 * A starter's id is `builtin-<key>`; the key is what the picker
 * uses to render the localized name + description from the
 * dictionary. Exported so the mapping itself is unit-testable
 * without rendering (an unknown id is never a starter).
 */
export function builtinKeyFromId(id: string): BuiltinTemplateKey | null {
  if (!id.startsWith("builtin-")) return null;
  const key = id.slice("builtin-".length);
  return key === "annual-dinner" ||
    key === "wedding" ||
    key === "standing-reception" ||
    key === "conference"
    ? key
    : null;
}

export function starterNameKey(key: BuiltinTemplateKey): keyof Dict {
  return key === "annual-dinner"
    ? "starterAnnualDinnerName"
    : key === "wedding"
      ? "starterWeddingName"
      : key === "standing-reception"
        ? "starterStandingReceptionName"
        : "starterConferenceName";
}

export function starterDescKey(key: BuiltinTemplateKey): keyof Dict {
  return key === "annual-dinner"
    ? "starterAnnualDinnerDesc"
    : key === "wedding"
      ? "starterWeddingDesc"
      : key === "standing-reception"
        ? "starterStandingReceptionDesc"
        : "starterConferenceDesc";
}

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
 * tests can render it without the fetch). The row content is the
 * ONE shared rendering (TemplateRowContent — name, hall line,
 * meals, rules note, created/source meta), so the picker, the
 * dashboard list and /home can never drift apart again. The row
 * tap expands the preview (children, rendered below the button
 * inside the same list item); applying happens from the preview's
 * "Use this setup" button, never from the row itself.
 */
export function TemplatePickerRow({
  t,
  dict,
  lang = "en",
  selected,
  disabled,
  onSelect,
  displayName,
  displayDesc,
  layout,
  children,
}: {
  t: TemplateSummary;
  dict: Dict;
  /** Step 5 (D4 follow-up): the current language, for the venue
   * name in the hall line — defaults to "en" for bare renders. */
  lang?: Lang;
  selected: boolean;
  disabled: boolean;
  /** Step 6 (E P4): the row tap — the picker toggles the preview. */
  onSelect: (id: string) => void;
  /**
   * Step 5 (D3): a starter row shows its localized name +
   * description from the dictionary instead of the summary's
   * English fallback name and meal names — the starter is product
   * copy, not host data, so it renders in the current language.
   * Absent = an owned row, unchanged (host name + meal names).
   */
  displayName?: string;
  displayDesc?: string;
  /**
   * Step 7 (integration round, F P3): the template's hall as a
   * mini twin map, rendered at the top of the row — a template's
   * hall is its identity, and the row used to hide it until the
   * preview was expanded. Absent = no map (hall-less template,
   * or a venue the creation flow does not carry, e.g. a custom
   * hall — the expanded preview still shows that hall from the
   * snapshot).
   */
  layout?: {
    tables: TableWithSeats[];
    theme: VenueTheme;
    features: HallFeature[] | null;
  };
  /** Step 6 (E P4): the expanded preview, rendered below the row. */
  children?: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(t.id)}
        disabled={disabled}
        aria-pressed={selected}
        aria-expanded={children !== undefined && children !== null}
        className="w-full overflow-hidden rounded-xl border p-3 text-left disabled:opacity-50"
        style={{
          borderColor: selected ? "#C9A227" : "#C9A22744",
          borderWidth: selected ? 2 : 1,
          background: selected ? "#C9A22714" : "transparent",
        }}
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
        <TemplateRowContent
          t={t}
          dict={dict}
          lang={lang}
          displayName={displayName}
          displayDesc={displayDesc}
        />
      </button>
      {children}
    </li>
  );
}

export default function TemplatePicker({
  onSelect,
  selectedId,
  onClear,
  signedIn: signedInProp,
  layouts,
  venues,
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
  /**
   * Step 7 (integration round, F P3): the creation flow's own
   * venue layouts + built-in venues (the /events/new page's
   * props, built-ins only — the v2.4.1 rule: no custom venue
   * reaches this picker). A row whose template names one of
   * these venues shows its mini twin map; absent = no row maps
   * (bare renders, tests). Custom-hall templates keep the
   * expanded preview as their map.
   */
  layouts?: Record<string, TableWithSeats[]>;
  venues?: Venue[];
}) {
  const { dict, lang } = useLang();
  const [templates, setTemplates] = useState<TemplateSummary[] | null>(null);
  // Step 5 (D3): the public starter templates — fetched with the
  // same request as the owned list (`?builtins=1`), rendered above
  // it, for signed-in hosts and anonymous visitors alike.
  const [builtins, setBuiltins] = useState<TemplateSummary[] | null>(null);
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
  // Step 6 (integration round, E P4): the expanded preview — one
  // row at a time. The preview snapshot comes from the same cache
  // the apply path reads, so expanding never fetches twice and
  // applying from the preview is instant when the snapshot is
  // already cached.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  // Step 6 (integration round, E P7): the text filter, shown once
  // the owned list exceeds ~5 rows.
  const [filterQuery, setFilterQuery] = useState("");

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

  // Step 6 (E P4): load the snapshot a preview needs. Rows tapped
  // from the picker have no fromEvent — the plain fetch answers
  // for owned templates (account session) and for starters
  // (public). The cache is shared with fetchOne, so a previewed
  // template applies without a second fetch, and the loading state
  // is separate from loadingOne so expanding never disables rows.
  const loadPreview = useCallback(
    async (id: string) => {
      if (cacheRef.current.get(id)) return;
      setPreviewLoadingId(id);
      setPreviewError(null);
      const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
      try {
        const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
          headers: csrfHeaders(),
          signal: wait.signal,
        });
        if (!res.ok) throw new Error("template load failed");
        const data = (await res.json()) as {
          template?: { name?: string; snapshot?: TemplateSnapshot };
        };
        if (!data.template?.snapshot) throw new Error("template load failed");
        cacheRef.current.set(id, data.template.snapshot);
        const name = data.template.name;
        if (typeof name === "string" && name.length > 0) {
          setNamesById((prev) => (prev[id] ? prev : { ...prev, [id]: name }));
        }
      } catch (err) {
        setPreviewError(
          err instanceof Error ? translateKnownMessage(err.message, dict) : dict.error,
        );
      } finally {
        wait.done();
        setPreviewLoadingId(null);
      }
    },
    [dict],
  );

  const togglePreview = useCallback(
    (id: string) => {
      setPreviewError(null);
      if (expandedId === id) {
        setExpandedId(null);
        return;
      }
      setExpandedId(id);
      void loadPreview(id);
    },
    [expandedId, loadPreview],
  );

  const applyFromPreview = useCallback(
    (id: string) => {
      setExpandedId(null);
      void select(id, null);
    },
    [select],
  );

  useEffect(() => {
    // Step 5 (D3): the list fetch ALWAYS runs — even for anonymous
    // visitors — because it now carries the public starters too
    // (`?builtins=1` answers 200 with an empty private list instead
    // of a 401). Anonymous visitors have no owned library, so the
    // fetch returns only starters; a session that died between the
    // page render and the mount still falls back to signed-out
    // below. The ?template= pre-select in the next effect still
    // runs for secret-link hosts.
    let cancelled = false;
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    (async () => {
      try {
        const res = await fetch(`/api/templates?builtins=1`, {
          headers: csrfHeaders(),
          signal: wait.signal,
        });
        if (res.status === 401) {
          if (!cancelled) {
            setSignedIn(false);
            setTemplates([]);
            setBuiltins([]);
          }
          return;
        }
        if (!res.ok) throw new Error("templates load failed");
        const data = (await res.json()) as {
          templates?: TemplateSummary[];
          builtins?: TemplateSummary[];
        };
        if (!cancelled) {
          setTemplates(data.templates ?? []);
          setBuiltins(data.builtins ?? []);
        }
      } catch {
        if (!cancelled) setLoadError(dict.templatesLoadError);
      } finally {
        wait.done();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dict.templatesLoadError]);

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
  // Step 5 (D3): a starter's applied banner names it in the
  // current language (dictionary), not the API's English fallback
  // name — the fetch stores the fallback in namesById, so the
  // dictionary wins here first.
  const selectedBuiltinKey = selectedId ? builtinKeyFromId(selectedId) : null;
  const selectedName =
    selected?.name ??
    (selectedBuiltinKey ? dict[starterNameKey(selectedBuiltinKey)] : null) ??
    (selectedId ? namesById[selectedId] ?? null : null);
  const selectedNoHall = selected
    ? selected.venueName === null
    : selectedSnapshot
      ? selectedSnapshot.hall === null
      : false;
  // Step 6 (D5): the applied banner names the seating-off state so
  // the host sees, before pressing Create, that the filled hall
  // will have no seats.
  const selectedSeatingOff =
    selected?.seatingOff === true || selectedSnapshot?.hall?.seatingOff === true;
  const visibleTemplates = filterTemplateSummaries(templates ?? [], filterQuery);

  // Step 7 (integration round, F P3): a row's mini twin map —
  // the template's venue looked up in the creation flow's own
  // built-in layouts. A hall-less template, or a venue this flow
  // does not carry, gets no map (undefined, not a broken one).
  function rowLayout(t: TemplateSummary):
    | {
        tables: TableWithSeats[];
        theme: VenueTheme;
        features: HallFeature[] | null;
      }
    | undefined {
    if (!t.venueId || !layouts) return undefined;
    const venue = (venues ?? []).find((v) => v.id === t.venueId);
    const tables = layouts[t.venueId];
    if (!venue || !tables) return undefined;
    return { tables, theme: venue.theme, features: venue.features };
  }

  // The expanded preview for one row: the cached snapshot when it
  // is there, a loading line while it loads, the named error when
  // the fetch failed (e.g. deleted in another tab).
  function previewFor(t: TemplateSummary, displayDesc?: string) {
    if (expandedId !== t.id) return null;
    const snapshot = cacheRef.current.get(t.id) ?? null;
    if (snapshot) {
      return (
        <TemplatePreview
          snapshot={snapshot}
          summary={t}
          dict={dict}
          lang={lang}
          displayDesc={displayDesc}
          onApply={() => applyFromPreview(t.id)}
          onClose={() => setExpandedId(null)}
        />
      );
    }
    if (previewLoadingId === t.id) {
      return <p className="mt-2 text-sm opacity-70">{dict.loading}</p>;
    }
    if (previewError) {
      return (
        <p role="alert" className="mt-2 text-sm font-semibold">
          {previewError}
        </p>
      );
    }
    return null;
  }

  return (
    <section className="mt-6 rounded-2xl border p-4" aria-label={dict.templatesPickTitle}>
      <h2 className="font-serif text-2xl font-semibold">{dict.templatesPickTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{dict.templatesPickHint}</p>

      {/* Step 5 (D3): the starter templates — everyone, including
          anonymous visitors. The old dead sign-in line used to be
          the whole picker for them; the gallery replaces it, and the
          sign-in action moves below as the path to YOUR templates. */}
      {templates === null && builtins === null && !loadError ? (
        <p className="mt-3 text-sm opacity-70">{dict.loading}</p>
      ) : (
        <>
          {builtins !== null && builtins.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-bold">{dict.templatesStartersTitle}</h3>
              <p className="mt-0.5 text-sm opacity-70">{dict.templatesStartersHint}</p>
              <ul className="mt-2 space-y-2">
                {builtins.map((t) => {
                  const key = builtinKeyFromId(t.id);
                  return (
                    <TemplatePickerRow
                      key={t.id}
                      t={t}
                      dict={dict}
                      lang={lang}
                      selected={t.id === selectedId}
                      disabled={loadingOne}
                      onSelect={(id) => togglePreview(id)}
                      displayName={key ? dict[starterNameKey(key)] : undefined}
                      displayDesc={key ? dict[starterDescKey(key)] : undefined}
                      layout={rowLayout(t)}
                    >
                      {previewFor(t, key ? dict[starterDescKey(key)] : undefined)}
                    </TemplatePickerRow>
                  );
                })}
              </ul>
            </div>
          )}

          {!signedIn ? (
            <div className="mt-4">
              <p className="text-sm opacity-70">{dict.templatesPickSignIn}</p>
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
            </div>
          ) : loadError ? (
            <p role="alert" className="mt-3 text-sm font-semibold">
              {loadError}
            </p>
          ) : templates === null ? (
            <p className="mt-3 text-sm opacity-70">{dict.loading}</p>
          ) : (
            <div className="mt-4">
              <h3 className="text-sm font-bold">{dict.templatesYourTitle}</h3>
              {templates.length > 5 && (
                <TemplateListFilter
                  query={filterQuery}
                  onQuery={setFilterQuery}
                  dict={dict}
                />
              )}
              {templates.length === 0 ? (
                <p className="mt-0.5 text-sm opacity-70">{dict.templatesPickNone}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {visibleTemplates.map((t) => (
                    <TemplatePickerRow
                      key={t.id}
                      t={t}
                      dict={dict}
                      lang={lang}
                      selected={t.id === selectedId}
                      disabled={loadingOne}
                      onSelect={(id) => togglePreview(id)}
                      layout={rowLayout(t)}
                    >
                      {previewFor(t)}
                    </TemplatePickerRow>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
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
      {selectedId && selectedSeatingOff && (
        <p className="mt-2 text-sm font-semibold">{dict.templatesAppliedSeatingOff}</p>
      )}
    </section>
  );
}
