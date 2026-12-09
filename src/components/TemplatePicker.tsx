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
  lang = "en",
  selected,
  disabled,
  onSelect,
  displayName,
  displayDesc,
}: {
  t: TemplateSummary;
  dict: Dict;
  /** Step 5 (D4 follow-up): the current language, for the venue
   * name in the hall line — defaults to "en" for bare renders. */
  lang?: Lang;
  selected: boolean;
  disabled: boolean;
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
        <span className="block font-bold">{displayName ?? t.name}</span>
        <span className="mt-0.5 block text-sm opacity-70">
          {templateHallLine(t, dict.templatesNoHall, dict.templatesTablesSeats, lang)}
        </span>
        <span className="mt-0.5 block text-sm opacity-70">
          {displayDesc ?? t.meals.join(" · ")}
        </span>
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
                      onSelect={(id) => select(id, null)}
                      displayName={key ? dict[starterNameKey(key)] : undefined}
                      displayDesc={key ? dict[starterDescKey(key)] : undefined}
                    />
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
              {templates.length === 0 ? (
                <p className="mt-0.5 text-sm opacity-70">{dict.templatesPickNone}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {templates.map((t) => (
                    <TemplatePickerRow
                      key={t.id}
                      t={t}
                      dict={dict}
                      lang={lang}
                      selected={t.id === selectedId}
                      disabled={loadingOne}
                      onSelect={(id) => select(id, null)}
                    />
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
    </section>
  );
}
