"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

/**
 * Design40 slice B — the two-face artefact (public-face plan §3.1).
 * One sample night, two faces: as a guest (the arch invitation,
 * server-rendered by the landing and passed as children) and as
 * the organizer (the same night from behind — replies, seats,
 * door). The segmented switch is the one gesture that teaches the
 * whole platform; its labels announce organizer power above the
 * fold even untouched. Default face is the guest (emotion first).
 *
 * The one gold CTA splits by face because /studio serves the
 * invitation studio only: guest face starts an occasion there,
 * organizer face starts organizing at the account home. Never
 * two gold buttons. Organizer numbers are a labelled sample —
 * never live data, never guest names. No animation beyond colour,
 * so reduced-motion and first paint (guest face in the HTML)
 * need no special case.
 */
export type TwoFaceCopy = {
  ctaGuest: string;
  ctaOrganizer: string;
  faceGuest: string;
  faceOrganizer: string;
  switchLabel: string;
  caption: string;
  organizerOpen: string;
  organizerTonight: string;
  organizerRows: readonly (readonly [string, string])[];
  /** Design29 spatial scene labels (visual proof, aria-hidden). */
  verdict: string;
  hallLabel: string;
  doorLabel: string;
};

type Face = "guest" | "organizer";
const FACES: readonly Face[] = ["guest", "organizer"];

export default function TwoFaceArtefact({
  copy,
  ctaGuestHref,
  ctaOrganizerHref,
  organizerHref,
  children,
}: {
  copy: TwoFaceCopy;
  ctaGuestHref: string;
  ctaOrganizerHref: string;
  organizerHref: string;
  /** The guest face: the arch invitation, rendered by the server. */
  children: ReactNode;
}) {
  const [face, setFace] = useState<Face>("guest");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const organizer = face === "organizer";

  const pick = (next: Face, focus = false) => {
    setFace(next);
    if (focus) buttons.current[FACES.indexOf(next)]?.focus();
  };

  return (
    <div data-two-face>
      {/* One gold step; its words and destination follow the face. */}
      <div className="mt-5 flex flex-col items-center">
        <Link
          href={organizer ? ctaOrganizerHref : ctaGuestHref}
          data-landing-primary
          data-cta-face={face}
          className="btn-gold inline-flex min-h-[56px] items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold"
        >
          <span>{organizer ? copy.ctaOrganizer : copy.ctaGuest}</span>
          <ArrowRight className="door-arrow h-5 w-5 shrink-0 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
        </Link>
        {/* No second "see a sample" text link: the artefact below
            IS the sample way in (tap the seal) — one way per job,
            choice diet. Its accessible name carries the sample
            words (page sr-only prefix). */}
      </div>

      {/* Design29 — Arch-in-the-Night spatial scene: the sealed
          invitation stands centre-stage in a framed night, the
          hall miniature and door ticket float at its sides in
          perspective, the organizer verdict rests above. Real
          product surfaces only; side cards are decorative proof
          (aria-hidden — the faces below carry the meaning), no
          invented numbers, logos or testimonials. */}
      <div data-hero-proof data-night-scene className="night-scene">
        <span aria-hidden="true" className="night-verdict">
          <svg viewBox="0 0 16 16" className="night-verdict-check"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {copy.verdict}
        </span>
        <span aria-hidden="true" data-surface="hall" className="night-card night-card-hall">
          <span className="night-card-label">{copy.hallLabel}</span>
          <svg viewBox="0 0 120 84" className="night-hall-map">
            <rect x="34" y="4" width="52" height="9" rx="4.5" className="night-hall-stage" />
            {[[26, 34], [60, 30], [94, 34], [42, 62], [78, 62]].map(([cx, cy]) => (
              <g key={`${cx}-${cy}`}>
                <circle cx={cx} cy={cy} r="10" className="night-hall-table" />
                {[0, 60, 120, 180, 240, 300].map((a) => (
                  <circle key={a} cx={cx + 14 * Math.cos((a * Math.PI) / 180)} cy={cy + 14 * Math.sin((a * Math.PI) / 180)} r="2.4" className="night-hall-seat" />
                ))}
              </g>
            ))}
          </svg>
        </span>
        <span aria-hidden="true" data-surface="door" className="night-card night-card-door">
          <span className="night-card-label">{copy.doorLabel}</span>
          <span className="night-ticket">
            <span className="night-ticket-code"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
            <span className="night-ticket-lines"><i /><i /></span>
          </span>
        </span>
        <div hidden={organizer} data-face-panel="guest" className="night-centre face-panel-in" key={organizer ? "g-off" : "guest"}>
          {children}
        </div>
        <div hidden={!organizer} data-face-panel="organizer" className="night-centre face-panel-in" key={organizer ? "organizer" : "o-off"}>
          <Link
            href={organizerHref}
            data-organizer-proof
            className="relative flex min-h-[17.5rem] flex-col justify-center overflow-hidden rounded-b-[14px] rounded-t-[999px] border px-6 pb-10 pt-12 text-start sm:px-10"
            style={{
              background: "var(--night-surface)",
              color: "var(--ivory-on-burgundy)",
              borderColor: "color-mix(in srgb, var(--brand-gold) 45%, transparent)",
            }}
          >
            <span className="sr-only">{copy.organizerOpen}: </span>
            <span className="block text-center text-base font-bold tabular-nums">
              {copy.organizerTonight}
            </span>
            <span className="mt-5 block">
              {copy.organizerRows.map(([title, what]) => (
                <span
                  key={title}
                  className="block border-t py-3"
                  style={{ borderColor: "color-mix(in srgb, currentColor 22%, transparent)" }}
                >
                  <span className="block text-sm font-bold leading-snug">{title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed opacity-75">{what}</span>
                </span>
              ))}
            </span>
          </Link>
        </div>

        {/* Segmented switch overlapping the artefact foot. */}
        <div
          role="group"
          aria-label={copy.switchLabel}
          data-face-switch
          className="relative z-10 mx-auto -mt-6 flex w-fit rounded-full border p-1 shadow-sm"
          style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)" }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              pick(organizer ? "guest" : "organizer", true);
            } else if (e.key === "Home" || e.key === "End") {
              e.preventDefault();
              pick(e.key === "Home" ? "guest" : "organizer", true);
            }
          }}
        >
          {FACES.map((f, i) => {
            const selected = face === f;
            return (
              <button
                key={f}
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                type="button"
                data-face={f}
                aria-pressed={selected}
                onClick={() => pick(f)}
                className="min-h-11 rounded-full px-5 text-sm font-bold motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                style={
                  selected
                    ? { background: "var(--chrome-ink)", color: "var(--chrome-bg)" }
                    : { color: "var(--chrome-ink-2)" }
                }
              >
                {f === "guest" ? copy.faceGuest : copy.faceOrganizer}
              </button>
            );
          })}
        </div>

        {/* Honesty, once, under the artefact — never on the paper. */}
        <p
          data-sample-caption
          data-demo-explained
          className="night-caption mx-auto mt-4 max-w-md text-center text-xs leading-relaxed"
        >
          {copy.caption}
        </p>
      </div>
    </div>
  );
}
