"use client";

/**
 * The organizer mark at host-line scale (Phase 4, Direction 1+2,
 * O5 amendment — decision (b), locked 2026-12-08).
 *
 * ONE component renders the mark on every surface that shows it —
 * the guest invitation, the entry card, and the Settings "What the
 * guest sees" preview — so the three can never drift apart.
 *
 * - Small only: h-5 w-5 (20 px), the host line's own scale. The
 *   event seal is h-20 (80 px); the mark is a quarter of it and
 *   never competes with it. Seal / script / guest-name / entry-card
 *   hierarchy is untouched.
 * - Logo: the resolved data URL, object-contain (letterbox, never
 *   stretched — the O4 gates already refused a stretched source).
 *   A load failure falls back to the monogram, never a broken
 *   image icon (the O4 degradation rule).
 * - Monogram: the resolved name's first letter in a small ring —
 *   the seal's derivation at a quarter scale.
 * - mark "none" renders nothing. The host line still renders its
 *   text next to it; hiding the whole line is the show switch /
 *   per-event hide, not the mark's job.
 * - Decorative: the host line next to it already names the
 *   organizer, so the mark carries no alt text.
 *
 * Tones: "accent" on the invitation and the Settings preview
 * (gold or the brand colour, on black) and "dark" on the entry
 * card (dark ink on the paper-white ticket — gold on white is
 * ~2.9:1, the host line's own reason for dark ink there).
 * D9 (market readiness): on the entry card the LOGO rides on a
 * dark chip (the ticket's own dark ink) so a light/pale logo stays
 * visible on white; the monogram is never chipped (its dark ring
 * already reads), and the invitation needs no chip (black ground).
 */
import { useState } from "react";
import {
  organizerMonogram,
  type ProfileLang,
} from "@/lib/shared/organizer-identity";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";

export default function OrganizerMark({
  organizer,
  lang,
  tone,
  accent,
}: {
  organizer: EffectiveOrganizerIdentity;
  lang: ProfileLang;
  /** "accent" = gold/brand on black; "dark" = ticket ink on white. */
  tone: "accent" | "dark";
  /** The accent colour for the "accent" tone (theme.gold). */
  accent?: string;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const color = tone === "dark" ? "#2A1D13" : (accent ?? "#C9A227");
  const monogram = organizerMonogram(organizer, lang);

  // The logo renders only when the precedence resolved to it AND
  // its bytes arrived AND it loads — any of those failing falls
  // through to the monogram below, never to a broken image.
  // D9 (market readiness): on the paper-white entry card (tone
  // "dark") a light/pale logo is invisible on white — so the logo
  // rides on a dark chip there, never refused. The chip is the
  // ticket's own dark ink (#2A1D13); on the black invitation
  // (tone "accent") the logo already sits on black, so no chip.
  if (organizer.mark === "logo" && organizer.logo && !logoFailed) {
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={organizer.logo}
        alt=""
        aria-hidden="true"
        data-mark-kind="logo"
        onError={() => setLogoFailed(true)}
        className="h-5 w-5 shrink-0 object-contain"
      />
    );
    if (tone === "dark") {
      return (
        <span
          aria-hidden="true"
          data-mark-kind="logo-chip"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ background: "#2A1D13" }}
        >
          {img}
        </span>
      );
    }
    return img;
  }
  // Monogram: the direct path, and the fallback when a logo
  // failed to arrive or to load. "none" renders nothing.
  if (monogram && organizer.mark !== "none") {
    return (
      <span
        aria-hidden="true"
        data-mark-kind="monogram"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-serif text-xs font-semibold"
        style={{ borderColor: color, color }}
      >
        {monogram}
      </span>
    );
  }
  return null;
}
