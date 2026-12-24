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
      {/* One gold step; its words and destination follow the face. */}
      <div className="mt-5 flex flex-col items-center">
        <Link
          href={organizer ? ctaOrganizerHref : ctaGuestHref}
          data-landing-primary
          data-cta-face={face}
          className="btn-gold inline-flex min-h-[56px] items-center gap-2 rounded-full px-8 py-3.5 text-base font-bold"
        >
          <span>{organizer ? copy.ctaOrganizer : copy.ctaGuest}</span>
          <ArrowRight className="door-arrow h-5 w-5 shrink-0" strokeWidth={2} aria-hidden="true" />
        </Link>
        <Link
          href={sampleHref}
          data-demo-guest-cta
          className="chrome-ink-2 inline-flex min-h-11 items-center px-3 text-sm font-semibold underline underline-offset-4"
        >
          {copy.sampleLink}
        </Link>
      </div>

      <div data-hero-proof className="relative mx-auto mt-2 w-full max-w-md">
        <div hidden={organizer} data-face-panel="guest">
          {children}
        </div>
        <div hidden={!organizer} data-face-panel="organizer">
          <Link
            href={organizerHref}
            data-organizer-proof
            className="relative flex min-h-[17.5rem] flex-col justify-center overflow-hidden rounded-b-[14px] rounded-t-[999px] border px-6 pb-10 pt-12 text-start sm:px-10"
            style={{
              background: "var(--chrome-ink)",
              color: "var(--chrome-bg)",
              borderColor: "var(--chrome-line-strong)",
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
          className="chrome-ink-2 mx-auto mt-3 max-w-md text-center text-xs leading-relaxed"
        >
          {copy.caption}
        </p>
      </div>
    </div>
  );
}
