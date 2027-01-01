"use client";

/**
 * Teddy design taste (S4, docs/invitation-design.md) — the little
 * bear does a real operation, not a chat facade: the host describes
 * the night in their own words, deterministic taste parsing brings
 * exactly three genuinely different directions with their names on
 * them, they pick one, confirm exactly what stays and that nothing
 * is sent, and only then does anything change.
 *
 * Editor context (event-bound): directions + hash-bound apply over
 * the existing design routes; the confirmed direction appends a
 * revision guests then open (S3 renderer switch), and the editor
 * behind the panel syncs through the bridge. No head yet = honest
 * guidance to save the first version, never fake directions.
 *
 * Studio context (signed-in draft on device): the same parser and
 * pattern engine run on device at zero cost; confirming carries
 * the pattern into the local draft, which becomes design version
 * 1 on publish. Nothing is sent, nothing is published for them.
 *
 * Deterministic only: the model budget cap is an activation check,
 * not spend-enforced, and no model call is wired in the brain
 * (docs/agent-model-costs.md) — so there is no prompt here at all,
 * no guest data could enter one, and the taste text is read once
 * and never stored. Waheed: emotion before features (names lead
 * every card), measured 60-30-10 from pattern tokens, choice diet
 * of three, one next step at a time.
 */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import {
  dispatchAiDesignChoice,
  getAiPanelPreviewFacts,
  publishAiDesignApplied,
} from "@/lib/ai-panel-bridge";
import type { AiDesignTasteProps } from "@/lib/ai-panel-types";
import { proposeDesigns, type DesignProposal } from "@/lib/agent-design";
import { parseDesignTaste } from "@/lib/shared/design-taste";
import { isStudioOccasion } from "@/lib/shared/studio-draft";
import { DesignDirectionCard } from "@/lib/design-direction-card";

interface Direction {
  proposal: DesignProposal;
  /** Editor only: bound to the exact head the host is looking at. */
  confirmHash?: string;
}

export function AiDesignTaste({
  eventId, eventName, eventDate, studio, onClose,
}: AiDesignTasteProps) {
  const { dict, lang } = useLang();
  const [taste, setTaste] = useState("");
  const [directions, setDirections] = useState<Direction[] | null>(null);
  const [selected, setSelected] = useState<Direction | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [noHead, setNoHead] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [coverPhoto, setCoverPhoto] = useState<string | null>(null);
  const [place, setPlace] = useState("");
  const intentKey = useRef<string | null>(null);
  const keyFor = () => {
    if (!intentKey.current) intentKey.current = crypto.randomUUID();
    return intentKey.current;
  };

  // Editor: read the head once — its film dresses the cards (photo,
  // place) and its absence is the honest first step, named before
  // the host writes a word.
  useEffect(() => {
    if (studio || !eventId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await hostFetch(`/api/events/${eventId}/design`, eventId, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (!cancelled) setSignIn(true);
          return;
        }
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!data || !("head" in data)) { setFailed(true); return; }
        if (!data.head) {
          setNoHead(true);
          return;
        }
        setCoverPhoto(data.head.doc?.film?.coverPhoto?.dataUrl ?? null);
        setPlace(data.head.doc?.film?.mapQuery ?? "");
      } catch {
        if (!cancelled) setSignIn(true);
      }
    })();
    return () => { cancelled = true; };
  }, [studio, eventId]);

  const facts = studio ? getAiPanelPreviewFacts() : null;
  const names = studio ? (facts?.name ?? "") : eventName;
  const when = (studio ? facts?.date : eventDate)
    ? new Date(studio ? facts!.date : eventDate)
    : null;
  const dateLine = when && !Number.isNaN(when.getTime())
    ? when.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
      })
    : "";

  async function ask() {
    setBusy(true);
    setFailed(false);
    setNotice(null);
    setSelected(null);
    try {
      if (studio) {
        // On device, deterministic, zero cost; taste text read
        // once here and never stored anywhere.
        const occasion = facts?.occasion;
        if (!isStudioOccasion(occasion)) throw new Error("no-draft");
        const parsed = parseDesignTaste(taste, occasion);
        const proposals = proposeDesigns({
          ...parsed,
          currentDesignId: facts?.patternId ?? facts?.designId ?? null,
        });
        setDirections(proposals.map((proposal) => ({ proposal })));
        return;
      }
      if (!eventId) throw new Error("no-event");
      const res = await hostFetch(
        `/api/events/${eventId}/design/directions`, eventId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taste }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body?.code === "NO_DESIGN_HEAD") {
          setNoHead(true);
          return;
        }
        throw new Error("directions-refused");
      }
      const data = await res.json().catch(() => null);
      if (!data || !Array.isArray(data.directions)) {
        throw new Error("directions shape");
      }
      setDirections(data.directions);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function applySelected() {
    if (!selected) return;
    setBusy(true);
    setFailed(false);
    try {
      if (studio) {
        const landed = dispatchAiDesignChoice({
          patternId: selected.proposal.patternId,
          catalogueId: selected.proposal.catalogueId,
        });
        if (!landed) throw new Error("no-draft-handler");
        setDirections(null);
        setSelected(null);
        setNotice(dict.aiDesignStudioApplied);
        return;
      }
      if (!eventId || !selected.confirmHash) throw new Error("no-hash");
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
      const data = await res.json().catch(() => null) as
        { revision?: { doc?: unknown; revision?: unknown } } | null;
      if (!res.ok || !data?.revision?.doc ||
          typeof data.revision.revision !== "number") {
        throw new Error("apply-refused");
      }
      intentKey.current = null;
      // Editor behind the panel syncs: head refresh + catalogue
      // design into the film guests read. Preview stays truth.
      publishAiDesignApplied({
        eventId,
        patternId: selected.proposal.patternId,
        catalogueId: selected.proposal.catalogueId,
      });
      setDirections(null);
      setSelected(null);
      setNotice(dict.aiDesignApplied);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function goSaveFirst() {
    onClose();
    window.setTimeout(() => {
      document.getElementById("editor-design-directions")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  }

  return (
    <div className="py-3" data-teddy-design-taste>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm leading-relaxed" style={{ color: "var(--brand-ivory)" }}>
          {dict.aiDesignTastePrompt}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={dict.cancel}
          className="shrink-0 text-sm opacity-70"
        >
          ✕
        </button>
      </div>

      {signIn && (
        <p className="mt-3 text-sm font-semibold" role="status">
          {dict.designSignInNeeded}
        </p>
      )}

      {noHead && !signIn && (
        <div className="mt-3">
          <p className="text-sm leading-relaxed" role="status">
            {dict.aiDesignNoHead}
          </p>
          <button
            type="button"
            onClick={goSaveFirst}
            className="btn-primary mt-3 min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold"
          >
            {dict.designSaveFirstVersion}
          </button>
        </div>
      )}

      {!noHead && !signIn && (
        <>
          <label className="mt-3 block">
            <span className="eyebrow" style={{ color: "var(--brand-gold-light)" }}>
              {dict.designTasteLabel}
            </span>
            <input
              value={taste}
              onChange={(e) => setTaste(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void ask();
              }}
              maxLength={400}
              placeholder={dict.designTastePlaceholder}
              className="mt-2 w-full rounded-xl border bg-transparent px-4 py-3 text-sm"
              style={{
                borderColor: "var(--gold-hairline-strong)",
                color: "var(--brand-ivory)",
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void ask()}
            className="btn-primary mt-3 min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {dict.designDirectionsAsk}
          </button>
        </>
      )}

      {directions !== null && directions.length === 0 && (
        <p className="mt-4 text-sm font-semibold" role="status">
          {dict.designDirectionsEmpty}
        </p>
      )}

      {directions !== null && directions.length > 0 && (
        <div className="mt-4 grid gap-4">
          {directions.map((direction) => (
            <DesignDirectionCard
              key={direction.proposal.patternId}
              proposal={direction.proposal}
              names={names}
              dateLine={dateLine}
              place={studio ? (facts?.place ?? "") : place}
              coverPhoto={coverPhoto}
              lang={lang}
              applyLabel={dict.designDirectionApply}
              busy={busy}
              onPick={() => {
                intentKey.current = null;
                setSelected(direction);
                setFailed(false);
              }}
            />
          ))}
        </div>
      )}

      {selected && (
        <div
          className="mt-4 rounded-2xl border p-4"
          style={{ borderColor: "var(--gold-hairline-strong)" }}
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
          <p className="mt-1 text-sm opacity-80">
            {studio ? dict.aiDesignStudioConfirmWhat : dict.designConfirmWhat}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void applySelected()}
              className="btn-primary min-h-11 rounded-full px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {dict.designDirectionApply}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelected(null)}
              className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
              style={{ borderColor: "var(--gold-hairline-strong)" }}
            >
              {dict.cancel}
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="mt-4 text-sm font-semibold" role="status"
          style={{ color: "var(--brand-gold-light)" }}>
          {notice}
        </p>
      )}
      {failed && (
        <p className="mt-4 text-sm font-bold" role="alert">
          {dict.designSaveFailed}
        </p>
      )}
    </div>
  );
}
