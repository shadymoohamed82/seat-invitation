"use client";

/**
 * Three design directions, inside the editor where the host
 * already works (S3 step 3, docs/invitation-design.md).
 *
 * Screen imagined before code (Waheed, named): emotion before
 * features — the cards are the invitation itself at card scale,
 * the couple's names the one distinct element on each; measured
 * 60-30-10 comes from the pattern tokens themselves; choice
 * diet of exactly three; one next step at a time (save first
 * version → say the feeling → confirm one). The little bear
 * sits beside the title, nameless, host-side only — never on
 * the guest face, never beside an error.
 *
 * Safety shape: proposing writes nothing; applying is the
 * hash-bound confirm the server issued for this exact head,
 * behind an explicit confirm that names what stays and that
 * nothing is sent. Never auto-publish/send/delete. Since the
 * guest renderer switch (step 4) a confirmed direction is the
 * look guests open — catalogue through the film, agent pattern
 * through the head revision — and the editor preview wears the
 * same identity (onGuestDesign), so preview is truth.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import SeatMascot from "@/components/mascot/SeatMascot";
import { hostFetch } from "@/lib/host-client";
import { subscribeAiDesignApplied } from "@/lib/ai-panel-bridge";
import type { DesignProposal } from "@/lib/agent-design";
import type { InvitationDesignDoc } from "@/lib/invitation-design";
import {
  guestDesignForEditor,
  humanDesignDoc,
} from "@/lib/shared/design-studio";
import type { GuestDesign } from "@/lib/shared/guest-design";
import type { StudioOccasion } from "@/lib/shared/studio-draft";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import type { WeddingFilm } from "@/lib/shared/wedding-film";
import { DesignDirectionCard as DirectionCard } from "@/lib/design-direction-card";
import { ErrorNotice, LoadFailedNotice } from "@/components/ui";
import { DelayedLoading, SkeletonRows } from "@/components/shared/loading";

interface Head {
  revision: number;
  source: string;
  doc: InvitationDesignDoc;
}

interface Direction {
  proposal: DesignProposal;
  confirmHash: string;
}

// "signin" is only an auth refusal (401/403 — versions belong to
// the owning account). Every other load failure (store down,
// rate limit, network, malformed answer) is "failed": the
// load-failed notice + Try again, never a sign-in claim and
// never "no saved version yet".
type LoadState = "loading" | "ready" | "signin" | "failed";
type RefreshFailure = "signin" | "load";
/** Which action failed, so the copy names that action honestly:
 *  asking for directions is not a save. */
type FailedAction = "save" | "ask";

export default function DesignDirectionsPanel({
  eventId,
  occasion,
  film,
  eventName,
  eventDate,
  venueLine,
  onCatalogueDesign,
  onGuestDesign,
}: {
  eventId: string;
  occasion: StudioOccasion;
  film: WeddingFilm;
  eventName: string;
  eventDate: string;
  venueLine: string;
  onCatalogueDesign: (designId: WeddingDesignId) => void;
  /** Preview truth (step 4): the design identity guests open. */
  onGuestDesign?: (design: GuestDesign | null) => void;
}) {
  const { dict, lang } = useLang();
  const [load, setLoad] = useState<LoadState>("loading");
  const [head, setHead] = useState<Head | null>(null);
  const [taste, setTaste] = useState("");
  const [directions, setDirections] = useState<Direction[] | null>(null);
  const [selected, setSelected] = useState<Direction | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedAction | null>(null);
  // A refresh that fails after a known head keeps the known
  // version + controls on screen and names the failure above
  // them, instead of hiding everything behind sign-in.
  const [refreshFailed, setRefreshFailed] = useState<RefreshFailure | null>(null);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const loadedRef = useRef(false);
  // One idempotency key per intent: a retry of the same save or
  // apply replays server-side instead of double-writing.
  const intentKey = useRef<string | null>(null);
  const keyFor = () => {
    if (!intentKey.current) intentKey.current = crypto.randomUUID();
    return intentKey.current;
  };

  const refresh = useCallback(async () => {
    setRefreshBusy(true);
    const fail = (kind: RefreshFailure) => {
      if (loadedRef.current) {
        // Known data stays; an unconfirmed success claim does not.
        setNotice(null);
        setRefreshFailed(kind);
      } else {
        setLoad(kind === "signin" ? "signin" : "failed");
      }
    };
    try {
      const res = await hostFetch(`/api/events/${eventId}/design`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) {
        fail(res.status === 401 || res.status === 403 ? "signin" : "load");
        return;
      }
      const data = await res.json();
      // A 200 without a head field (or a head that is neither null
      // nor a revision) is a failed load — never "no version yet",
      // which would invite saving over an unseen head.
      const head = (data as { head?: unknown } | null)?.head;
      if (
        head === undefined
        || (head !== null
          && (typeof head !== "object"
            || typeof (head as Head).revision !== "number"
            || !(head as Head).doc))
      ) {
        fail("load");
        return;
      }
      setHead(head as Head | null);
      loadedRef.current = true;
      setRefreshFailed(null);
      setLoad("ready");
    } catch {
      fail("load");
    } finally {
      setRefreshBusy(false);
    }
  }, [eventId]);

  useEffect(() => { void refresh(); }, [refresh]);

  // S4: the teddy panel can apply a direction too — sync behind
  // it (head refresh + catalogue design into the film) so the
  // editor preview never disagrees with what guests open.
  const catalogueRef = useRef(onCatalogueDesign);
  catalogueRef.current = onCatalogueDesign;
  useEffect(() => subscribeAiDesignApplied((applied) => {
    if (applied.eventId !== eventId) return;
    void refresh();
    if (applied.catalogueId) {
      catalogueRef.current(applied.catalogueId as WeddingDesignId);
    }
    setDirections(null);
    setSelected(null);
    setNotice(dict.designApplied);
  }), [eventId, refresh, dict.designApplied]);

  const guestDesignRef = useRef(onGuestDesign);
  guestDesignRef.current = onGuestDesign;
  useEffect(() => {
    if (load !== "ready") return;
    guestDesignRef.current?.(guestDesignForEditor(head?.doc ?? null, film));
    // film identity changes per keystroke; only its designId can
    // change the guest look (keepPattern law).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, head, film.designId]);

  async function saveVersion() {
    setBusy(true);
    setFailed(null);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/design`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "human",
          idempotencyKey: keyFor(),
          doc: humanDesignDoc(film, head?.doc ?? null, occasion),
        }),
      });
      if (!res.ok) throw new Error("save-refused");
      const data = await res.json();
      // Validate before claiming the save or dropping the
      // idempotency key: a malformed answer keeps the same key,
      // so the retry replays instead of double-writing.
      if (!data.revision?.doc || typeof data.revision.revision !== "number") {
        throw new Error("save-refused");
      }
      intentKey.current = null;
      setHead({
        revision: data.revision.revision,
        source: data.revision.source,
        doc: data.revision.doc,
      });
      setDirections(null);
      setSelected(null);
    } catch {
      setFailed("save");
    } finally {
      setBusy(false);
    }
  }

  async function ask() {
    setBusy(true);
    setFailed(null);
    setNotice(null);
    setSelected(null);
    try {
      const res = await hostFetch(
        `/api/events/${eventId}/design/directions`, eventId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taste }),
        },
      );
      if (!res.ok) throw new Error("directions-refused");
      const data = await res.json();
      // No directions list in the answer is a failure, not "no
      // direction fits that feeling" — only a real empty list
      // may say that. Known directions stay on screen either way.
      if (!Array.isArray(data.directions)) {
        throw new Error("directions-refused");
      }
      setDirections(data.directions);
    } catch {
      setFailed("ask");
    } finally {
      setBusy(false);
    }
  }

  async function applySelected() {
    if (!selected) return;
    setBusy(true);
    setFailed(null);
    setNotice(null);
    try {
      const res = await hostFetch(`/api/events/${eventId}/design`, eventId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "direction",
          idempotencyKey: keyFor(),
          patternId: selected.proposal.patternId,
          confirmHash: selected.confirmHash,
        }),
      });
      if (!res.ok) throw new Error("apply-refused");
      const data = await res.json();
      if (!data.revision?.doc || typeof data.revision.revision !== "number") {
        throw new Error("apply-refused");
      }
      intentKey.current = null;
      setHead({
        revision: data.revision.revision,
        source: data.revision.source,
        doc: data.revision.doc,
      });
      // Catalogue identity reaches guests through the film they
      // already read (editor autosave carries it, same link).
      if (selected.proposal.catalogueId) {
        onCatalogueDesign(selected.proposal.catalogueId);
      }
      setDirections(null);
      setSelected(null);
      setNotice(dict.designApplied);
    } catch {
      // Applying is a save of a new version — designSaveFailed
      // names it honestly; the confirm stays open for the retry.
      setFailed("save");
    } finally {
      setBusy(false);
    }
  }

  const when = eventDate ? new Date(eventDate) : null;
  const dateLine = when && !Number.isNaN(when.getTime())
    ? when.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
      })
    : "";

  return (
    <div
      id="editor-design-directions"
      className="mt-6 scroll-mt-24 border-t pt-5"
      style={{ borderColor: "var(--chrome-line)" }}
      data-design-directions
    >
      <div className="flex items-start gap-3">
        <SeatMascot state="welcome" size={44} className="shrink-0" />
        <div>
          <h3 className="font-serif text-xl font-semibold">
            {dict.designDirectionsTitle}
          </h3>
          <p className="mt-1 max-w-xl text-sm chrome-ink-3">
            {dict.designDirectionsWhat}
          </p>
        </div>
      </div>

      {load === "loading" && (
        <DelayedLoading>
          <SkeletonRows rows={1} label={dict.loading} className="mt-4" />
        </DelayedLoading>
      )}

      {load === "signin" && (
        <p className="mt-4 text-sm font-semibold" role="status">
          {dict.designSignInNeeded}
        </p>
      )}

      {load === "failed" && (
        <LoadFailedNotice
          onRetry={() => void refresh()}
          retryBusy={refreshBusy}
        />
      )}

      {load === "ready" && (
        <>
          {refreshFailed === "load" && (
            <LoadFailedNotice
              onRetry={() => void refresh()}
              retryBusy={refreshBusy}
            />
          )}
          {refreshFailed === "signin" && (
            <ErrorNotice
              title={dict.designSignInNeeded}
              onRetry={() => void refresh()}
              retryBusy={refreshBusy}
            />
          )}
          {head && (
            <p className="mt-4 text-sm font-semibold" role="status">
              {dict.designVersionLine.replace(
                "{version}", String(head.revision),
              )}
              {" · "}
              {head.source === "agent-direction"
                ? dict.designVersionFromDirection
                : dict.designVersionByYou}
            </p>
          )}

          {!head ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveVersion()}
              className="btn-gold mt-4 min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {dict.designSaveFirstVersion}
            </button>
          ) : (
            <>
              <label className="mt-4 block max-w-xl">
                <span className="eyebrow eyebrow-gold">
                  {dict.designTasteLabel}
                </span>
                <input
                  value={taste}
                  onChange={(e) => setTaste(e.target.value)}
                  maxLength={400}
                  placeholder={dict.designTastePlaceholder}
                  className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-[var(--ink,#3B2A1E)]"
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void ask()}
                  className="btn-gold min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {dict.designDirectionsAsk}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveVersion()}
                  className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {dict.designSaveVersion}
                </button>
              </div>
            </>
          )}

          {directions !== null && directions.length === 0 && (
            <p className="mt-4 text-sm font-semibold" role="status">
              {dict.designDirectionsEmpty}
            </p>
          )}

          {directions !== null && directions.length > 0 && (
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              {directions.map((direction) => (
                <DirectionCard
                  key={direction.proposal.patternId}
                  proposal={direction.proposal}
                  names={eventName}
                  dateLine={dateLine}
                  place={venueLine || film.mapQuery}
                  coverPhoto={film.coverPhoto?.dataUrl ?? null}
                  lang={lang}
                  applyLabel={dict.designDirectionApply}
                  busy={busy}
                  onPick={() => {
                    intentKey.current = null;
                    setSelected(direction);
                    setFailed(null);
                  }}
                />
              ))}
            </div>
          )}

          {selected && (
            <div
              className="mt-5 max-w-xl rounded-2xl border p-4"
              style={{ borderColor: "var(--chrome-line)" }}
              role="group"
              aria-label={dict.designConfirmTitle.replace(
                "{name}", selected.proposal.name[lang],
              )}
            >
              <p className="font-serif text-lg font-semibold">
                {dict.designConfirmTitle.replace(
                  "{name}", selected.proposal.name[lang],
                )}
              </p>
              <p className="mt-1 text-sm chrome-ink-3">
                {dict.designConfirmWhat}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void applySelected()}
                  className="btn-gold min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {dict.designDirectionApply}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                  className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {dict.cancel}
                </button>
              </div>
            </div>
          )}

          {notice && (
            <p className="mt-4 text-sm font-semibold" role="status">
              {notice}
            </p>
          )}
          {failed === "save" && (
            <ErrorNotice title={dict.designSaveFailed} />
          )}
          {failed === "ask" && (
            <ErrorNotice
              title={dict.errorTitle}
              reason={dict.errorWhy}
              action={dict.errorNext}
            />
          )}
        </>
      )}
    </div>
  );
}
