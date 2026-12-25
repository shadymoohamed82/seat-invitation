"use client";

/**
 * Template picker for the create flow.
 *
 * Lists the signed-in account's templates plus the public starter
 * templates (anonymous visitors see the starters, with sign-in as
 * the path to their own). Tapping a row expands an inline preview;
 * applying is a second explicit tap. Selecting copies the template
 * SNAPSHOT into form state, so deleting the template mid-flow
 * cannot break a create in progress. Load failures are named with
 * in-place retry and known rows retained; malformed responses are
 * failures, never an empty library. The guest never sees this.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";
import { csrfHeaders, hostFetch } from "@/lib/host-client";
import {
  startWaitTimeout, LOAD_TIMEOUT_MS, LoadFailedNotice,
} from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";
import { filterTemplateSummaries } from "@/lib/shared/template-display";
import { signInHref } from "@/lib/shared/self-serve-journey";
import { hallIdentity } from "@/lib/shared/hall-identity";
import { TemplateListFilter, TemplateRowContent } from "@/components/TemplateRow";
import TemplatePreview from "@/components/TemplatePreview";
import { TemplatePickerRow } from "./TemplatePickerRow";
import StarterRowsSkeleton from "@/components/StarterRowsSkeleton";
import type { HallFeature } from "@/lib/types";
import type { TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import type {
  TemplateSnapshot,
  TemplateSummary,
} from "@/lib/shared/template-types";
import type { Lang } from "@/lib/i18n-client";
import {
  builtinKeyFromId,
  createSelectSeq,
  starterDescKey,
  starterNameKey,
} from "./template-picker-helpers";
export {
  builtinKeyFromId,
  createSelectSeq,
  starterDescKey,
  starterNameKey,
} from "./template-picker-helpers";

export default function TemplatePicker({
  focusStarterKey,
  onSelect,
  selectedId,
  onClear,
  signedIn: signedInProp,
  layouts,
  venues,
}: {
  /** Declutter: arriving through a persona door, only that
   * door's starter shows first; the rest sit behind one quiet
   * reveal. Null/absent = the deliberate all view. */
  focusStarterKey?: string | null;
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
  // A list load that fails keeps any known rows on screen AND says
  // so (LoadFailedNotice + Try again below) — never the empty list,
  // never silent for anonymous visitors either.
  const [loadFailed, setLoadFailed] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [loadingOne, setLoadingOne] = useState(false);
  // A single-template load failure: the anonymous-private 404 keeps
  // its sign-in guidance; every other failure is the load-failed
  // notice whose Try again re-runs this exact select — never the
  // raw internal error string (EN) or the generic error (AR).
  const [oneError, setOneError] = useState<
    | { kind: "signin" }
    | { kind: "load"; id: string; fromEvent: string | null }
    | null
  >(null);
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
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);
  // Step 6 (integration round, E P7): the text filter, shown once
  // the owned list exceeds ~5 rows.
  const [filterQuery, setFilterQuery] = useState("");
  const [showOtherSetups, setShowOtherSetups] = useState(false);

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
        if (!data.template?.snapshot ||
            typeof data.template.snapshot !== "object" ||
            Array.isArray(data.template.snapshot)) {
          throw new Error("template load failed");
        }
        cacheRef.current.set(id, data.template.snapshot);
        const name = data.template.name;
        if (typeof name === "string" && name.length > 0) {
          setNamesById((prev) =>
            prev[id] ? prev : { ...prev, [id]: name },
          );
        }
        return data.template.snapshot;
      } catch {
        if (current()) {
          setOneError(
            status === 404 && !signedIn
              ? { kind: "signin" }
              : { kind: "load", id, fromEvent },
          );
        }
        return null;
      } finally {
        wait.done();
        if (current()) setLoadingOne(false);
      }
    },
    [signedIn],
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
      setPreviewErrorId(null);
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
        if (!data.template?.snapshot ||
            typeof data.template.snapshot !== "object" ||
            Array.isArray(data.template.snapshot)) {
          throw new Error("template load failed");
        }
        cacheRef.current.set(id, data.template.snapshot);
        const name = data.template.name;
        if (typeof name === "string" && name.length > 0) {
          setNamesById((prev) => (prev[id] ? prev : { ...prev, [id]: name }));
        }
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

  const togglePreview = useCallback(
    (id: string) => {
      setPreviewErrorId(null);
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

  // Step 5 (D3): the list fetch ALWAYS runs — even for anonymous
  // visitors — because it now carries the public starters too
  // (`?builtins=1` answers 200 with an empty private list instead
  // of a 401). Anonymous visitors have no owned library, so the
  // fetch returns only starters; a session that died between the
  // page render and the mount still falls back to signed-out
  // below. The ?template= pre-select in the next effect still
  // runs for secret-link hosts. A language switch refetches (the
  // starter rows re-localise from the same answer); a failure
  // then retains the known rows and names itself instead of
  // replacing them with the empty claim. Only the newest load may
  // apply — a slow earlier answer never clobbers a retry.
  const listSeqRef = useRef(0);
  const loadList = useCallback(async () => {
    const seq = ++listSeqRef.current;
    const current = () => listSeqRef.current === seq;
    setListLoading(true);
    const wait = startWaitTimeout(LOAD_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/templates?builtins=1`, {
        headers: csrfHeaders(),
        signal: wait.signal,
      });
      if (res.status === 401) {
        if (current()) {
          setSignedIn(false);
          setTemplates([]);
          setBuiltins([]);
          setLoadFailed(false);
        }
        return;
      }
      if (!res.ok) throw new Error("templates load failed");
      const data = (await res.json()) as {
        templates?: TemplateSummary[];
        builtins?: TemplateSummary[];
      };
      // A 200 without both lists is a failed load, not an empty
      // library with the starters gone.
      if (!Array.isArray(data.templates) || !Array.isArray(data.builtins)) {
        throw new Error("templates load failed");
      }
      if (current()) {
        setTemplates(data.templates);
        setBuiltins(data.builtins);
        setLoadFailed(false);
      }
    } catch {
      if (current()) setLoadFailed(true);
    } finally {
      wait.done();
      if (current()) setListLoading(false);
    }
    // `lang` is the refresh trigger (see above), not read here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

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
    // R2-2: the mini twin wears the hall's registry identity,
    // never a stale stored theme.
    return { tables, theme: hallIdentity(venue, lang).theme, features: venue.features };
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
      return (<DelayedLoading><SkeletonRows rows={1} label={dict.nightBeingSet} className="mt-2" /></DelayedLoading>);
    }
    if (previewErrorId === t.id) {
      return (
        <LoadFailedNotice
          onRetry={() => void loadPreview(t.id)}
          retryBusy={previewLoadingId === t.id}
        />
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
      {templates === null && builtins === null && !loadFailed ? (
        // Details Wave 1 (Slice 4, audit H9): shaped starter
        // skeleton in the initial HTML — never a bare "Loading…".
        <StarterRowsSkeleton dict={dict} />
      ) : (
        <>
          {loadFailed && (
            <LoadFailedNotice
              onRetry={() => void loadList()}
              retryBusy={listLoading}
            />
          )}
          {builtins !== null && builtins.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-bold">{dict.templatesStartersTitle}</h3>
              <p className="mt-0.5 text-sm opacity-70">{dict.templatesStartersHint}</p>
              <ul className="mt-2 space-y-2">
                {(focusStarterKey && !showOtherSetups
                  ? builtins.filter((t) => t.id === focusStarterKey)
                  : builtins
                ).map((t) => {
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
              {focusStarterKey && !showOtherSetups && builtins.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowOtherSetups(true)}
                  className="mt-3 text-sm font-semibold underline"
                >
                  {dict.doorOtherSetups}
                </button>
              )}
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
                href={signInHref(
                  selectedId ?? focusStarterKey
                    ? `/events/new?template=${encodeURIComponent(selectedId ?? focusStarterKey ?? "")}`
                    : "/events/new",
                )}
                className="mt-3 inline-block rounded-full border px-4 py-2 text-sm font-bold"
              >
                {dict.accountSignIn}
              </Link>
            </div>
          ) : templates === null ? (
            loadFailed ? null : (
              <DelayedLoading><SkeletonRows rows={3} label={dict.nightBeingSet} className="mt-3" /></DelayedLoading>
            )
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
              {templates.length === 0 || visibleTemplates.length === 0 ? (
                <p className="mt-0.5 text-sm opacity-70">{templates.length === 0 ? dict.templatesPickNone : dict.doorSearchNoResults}</p>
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

      {oneError?.kind === "signin" && (
        <p role="alert" className="mt-2 text-sm font-semibold">
          {dict.templatesNeedsSignIn}
        </p>
      )}
      {oneError?.kind === "load" && (
        <LoadFailedNotice
          onRetry={() => void select(oneError.id, oneError.fromEvent)}
          retryBusy={loadingOne}
        />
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
            className="pill-action rounded-full border px-4 py-2 text-sm font-bold"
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
