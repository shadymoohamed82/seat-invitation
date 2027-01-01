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
  sampleLink: string;
  faceGuest: string;
  faceOrganizer: string;
  switchLabel: string;
  caption: string;
  organizerOpen: string;
  organizerTonight: string;
  organizerRows: readonly (readonly [string, string])[];
  /** Design32 celebration scene labels (visual proof, aria-hidden). */
  verdict: string;
  hallLabel: string;
  hallSub: string;
  doorLabel: string;
  doorSub: string;
  rsvpChip: string;
  rsvpSub: string;
  seatChip: string;
  seatSub: string;
};

type Face = "guest" | "organizer";
const FACES: readonly Face[] = ["guest", "organizer"];

export default function TwoFaceArtefact({
  copy,
  ctaGuestHref,
  ctaOrganizerHref,
  sampleHref,
  organizerHref,
  children,
}: {
  copy: TwoFaceCopy;
  ctaGuestHref: string;
  ctaOrganizerHref: string;
  sampleHref: string;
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
      {/* One vivid step; its words and destination follow the face. */}
      <div className="mt-4 flex flex-col items-center">
        <Link
          href={organizer ? ctaOrganizerHref : ctaGuestHref}
          data-landing-primary
          data-cta-face={face}
          className="btn-primary inline-flex min-h-[56px] items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold"
        >
          <span>{organizer ? copy.ctaOrganizer : copy.ctaGuest}</span>
          <ArrowRight className="door-arrow h-5 w-5 shrink-0 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
        </Link>
        {/* Efficiency37 defect 6: the sample way in is a visible
            named link in BOTH languages — tap-the-seal alone was
            a hidden affordance (and extraction-invisible in EN).
            Quiet under the one primary step, never competing. */}
        {!organizer && (
          <Link
            href={sampleHref}
            data-landing-sample
            className="quiet-link mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            {copy.sampleLink}
          </Link>
        )}
      </div>

      {/* Design32 — bold celebration scene: the sealed invitation
          stands centre-stage in a glowing arch portal, hall map
          and door ticket float tilted in depth, RSVP and seat
          chips overlap them. Real product surfaces only; side
          cards/chips are decorative proof (aria-hidden — the
          faces below carry the meaning), sample numbers are
          labelled by the caption, no invented clients/proof. */}
      <div data-hero-proof data-night-scene className="night-scene">
        <span aria-hidden="true" className="night-verdict whitespace-nowrap text-xs">
          <svg viewBox="0 0 16 16" className="night-verdict-check"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {copy.verdict}
        </span>
        <span aria-hidden="true" data-surface="hall" className="night-card night-card-hall">
          <span className="night-card-label">{copy.hallLabel}</span>
          <svg viewBox="0 0 120 96" className="night-hall-map">
            {[0, 1, 2, 3].map((row) =>
              [0, 1, 2, 3, 4].map((col) => {
                const kind = (row * 5 + col) % 4;
                return (
                  <circle
                    key={`${row}-${col}`}
                    cx={14 + col * 23}
                    cy={14 + row * 23}
                    r="8.5"
                    className={`night-seat ${kind === 0 ? "night-seat-taken" : kind === 2 ? "night-seat-warm" : "night-seat-open"}`}
                  />
                );
              }),
            )}
          </svg>
          <span className="night-card-sub">{copy.hallSub}</span>
        </span>
        <span aria-hidden="true" data-surface="door" className="night-card night-card-door">
          <span className="night-card-label">{copy.doorLabel}</span>
          <span className="night-ticket-code"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
          <span className="night-card-sub">{copy.doorSub}</span>
        </span>
        <span aria-hidden="true" data-surface="rsvp" className="scene-chip scene-chip-rsvp">
          <strong>{copy.rsvpChip}</strong>
          <span>{copy.rsvpSub}</span>
        </span>
        <span aria-hidden="true" data-surface="seat" className="scene-chip scene-chip-seat">
          <strong>{copy.seatChip}</strong>
          <span>{copy.seatSub}</span>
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
              background: "var(--scene-deep)",
              color: "var(--scene-deep-ink)",
              borderColor: "color-mix(in srgb, var(--vivid) 55%, transparent)",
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
          className="relative z-10 mx-auto flex w-fit rounded-full p-1"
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
