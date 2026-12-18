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

interface Head {
  revision: number;
  source: string;
  doc: InvitationDesignDoc;
}

interface Direction {
  proposal: DesignProposal;
  confirmHash: string;
}

type LoadState = "loading" | "ready" | "signin";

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
  const [failed, setFailed] = useState(false);
  // One idempotency key per intent: a retry of the same save or
  // apply replays server-side instead of double-writing.
  const intentKey = useRef<string | null>(null);
  const keyFor = () => {
    if (!intentKey.current) intentKey.current = crypto.randomUUID();
    return intentKey.current;
  };

  const refresh = useCallback(async () => {
    try {
      const res = await hostFetch(`/api/events/${eventId}/design`, eventId, {
        cache: "no-store",
      });
      if (!res.ok) {
        setLoad("signin");
        return;
      }
      const data = await res.json();
      setHead(data.head ?? null);
      setLoad("ready");
    } catch {
      setLoad("signin");
    }
  }, [eventId]);

  useEffect(() => { void refresh(); }, [refresh]);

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
    setFailed(false);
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
      intentKey.current = null;
      setHead({
        revision: data.revision.revision,
        source: data.revision.source,
        doc: data.revision.doc,
      });
      setDirections(null);
      setSelected(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function ask() {
    setBusy(true);
    setFailed(false);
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
      setDirections(data.directions ?? []);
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
      setFailed(true);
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

      {load === "signin" && (
        <p className="mt-4 text-sm font-semibold" role="status">
          {dict.designSignInNeeded}
        </p>
      )}

      {load === "ready" && (
        <>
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
                  direction={direction}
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
                    setFailed(false);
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
          {failed && (
            <p className="mt-4 text-sm font-bold" role="alert">
              {dict.designSaveFailed}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * One direction as the invitation itself at card scale: pattern
 * ground/support/accent (its measured 60-30-10), its own arch or
 * frame, seal shape and name typography — three cards must read
 * as three different nights, never one recoloured. The couple's
 * photo leads only the photo-first direction; the others stay
 * typographic, so imagery stays calm and chosen.
 */
function DirectionCard({
  direction,
  names,
  dateLine,
  place,
  coverPhoto,
  lang,
  applyLabel,
  busy,
  onPick,
}: {
  direction: Direction;
  names: string;
  dateLine: string;
  place: string;
  coverPhoto: string | null;
  lang: "en" | "ar";
  applyLabel: string;
  busy: boolean;
  onPick: () => void;
}) {
  const p = direction.proposal;
  const theme = p.tokens.theme;
  const photoFirst = p.ritual === "photo-first" && coverPhoto;
  const nameClass = p.nameStyle === "script"
    ? "font-script text-3xl"
    : p.nameStyle === "serif"
      ? "font-serif text-2xl font-semibold"
      : "text-xl font-bold uppercase tracking-wide";
  const frameRadius = p.layout === "full-bleed-names"
    ? "4px"
    : p.layout === "framed-card" || p.layout === "editorial-grid"
      ? "10px"
      : "999px 999px 14px 14px";
  return (
    <article
      className="flex flex-col overflow-hidden rounded-2xl border shadow-sm"
      style={{ borderColor: `${theme.gold}66`, background: theme.bg }}
      data-direction={p.patternId}
    >
      <div
        className="mx-3 mt-3 flex flex-1 flex-col items-center px-4 pb-5 pt-6 text-center"
        style={{
          background: theme.surface,
          color: theme.ink,
          border: `1px solid ${theme.gold}80`,
          outline: p.motif === "double-frame"
            ? `1px solid ${theme.gold}55`
            : undefined,
          outlineOffset: p.motif === "double-frame" ? "4px" : undefined,
          borderRadius: frameRadius,
        }}
      >
        {photoFirst && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverPhoto}
            alt=""
            className="mb-4 h-28 w-full object-cover"
            style={{ borderRadius: "999px 999px 10px 10px" }}
          />
        )}
        <span
          aria-hidden
          className="flex h-9 w-9 items-center justify-center text-xs font-bold"
          style={{
            background: theme.gold,
            color: theme.surface,
            borderRadius: p.seal === "round" ? "999px" : "6px",
          }}
        >
          ◆
        </span>
        <span dir="auto" className={`mt-3 break-words leading-tight ${nameClass}`}>
          {names}
        </span>
        <span
          aria-hidden
          className="mt-3 h-px w-12"
          style={{ background: theme.gold }}
        />
        {dateLine && (
          <span className="mt-3 text-xs font-semibold" style={{ color: theme.muted }}>
            <bdi>{dateLine}</bdi>
          </span>
        )}
        {place && (
          <span dir="auto" className="mt-1 text-xs" style={{ color: theme.muted }}>
            {place}
          </span>
        )}
      </div>
      <div className="px-4 pb-4 pt-3" style={{ color: theme.ink }}>
        <h4 className="font-serif text-base font-semibold">{p.name[lang]}</h4>
        <p className="mt-1 text-sm leading-relaxed" style={{ color: theme.muted }}>
          {p.whyItFits[lang]}
        </p>
        <ul className="mt-2 space-y-0.5 text-xs" style={{ color: theme.muted }}>
          {p.whatChanges[lang].slice(0, 3).map((change) => (
            <li key={change}>· {change}</li>
          ))}
        </ul>
        <button
          type="button"
          disabled={busy}
          onClick={onPick}
          className="mt-3 min-h-11 w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
          style={{ background: theme.gold, color: theme.surface }}
        >
          {applyLabel}
        </button>
      </div>
    </article>
  );
}
