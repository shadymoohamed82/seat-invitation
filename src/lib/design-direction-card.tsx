"use client";

/**
 * One design direction card, shared by the editor panel (S3
 * step 3) and the teddy taste leaf (S4) — one card, never two
 * copies that drift. Lives in src/lib per the ai-panel-exchange
 * precedent: feature leaves and components both consume it.
 */
import type { DesignProposal } from "./agent-design";
import { guestCompositionFor } from "./shared/guest-layout";
import pattern from "@/components/invite/pattern-layout.module.css";

/**
 * One direction as the invitation itself at card scale: pattern
 * ground/support/accent (its measured 60-30-10), its own arch or
 * frame, seal shape and name typography — three cards must read
 * as three different nights, never one recoloured. The couple's
 * photo leads only the photo-first direction; the others stay
 * typographic, so imagery stays calm and chosen.
 */
export function DesignDirectionCard({
  proposal,
  names,
  dateLine,
  place,
  coverPhoto,
  lang,
  applyLabel,
  busy,
  onPick,
}: {
  proposal: DesignProposal;
  names: string;
  dateLine: string;
  place: string;
  coverPhoto: string | null;
  lang: "en" | "ar";
  applyLabel: string;
  busy: boolean;
  onPick: () => void;
}) {
  const p = proposal;
  const theme = p.tokens.theme;
  const photoFirst = p.ritual === "photo-first" && coverPhoto;
  // S6: card previews the guest composition truth at card scale.
  const composition = guestCompositionFor({
    theme, shape: {
      ritual: p.ritual, layout: p.layout, motif: p.motif,
      nameStyle: p.nameStyle, seal: p.seal, groundTone: p.groundTone,
    },
  });
  const startAligned = composition?.align === "start";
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
      className={`${pattern.root} flex flex-col overflow-hidden rounded-2xl border shadow-sm`}
      style={{ borderColor: `${theme.gold}66`, background: theme.bg }}
      data-direction={p.patternId}
      data-layout={composition?.layout ?? undefined}
    >
      <div
        data-part="card" className={`mx-3 mt-3 flex flex-1 flex-col px-4 pb-5 pt-6 ${startAligned ? "items-start text-start" : "items-center text-center"}`}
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
            data-part="photo"
            src={coverPhoto}
            alt=""
            className="mb-4 h-28 w-full object-cover"
            style={{ borderRadius: "999px 999px 10px 10px" }}
          />
        )}
        <span
          aria-hidden
          data-part="seal"
          className="flex h-9 w-9 items-center justify-center text-xs font-bold"
          style={{
            background: theme.gold,
            color: theme.surface,
            borderRadius: p.seal === "round" ? "999px" : "6px",
          }}
        >
          ◆
        </span>
        <span dir="auto" data-part="names" className={`mt-3 break-words leading-tight ${nameClass}`}>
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
