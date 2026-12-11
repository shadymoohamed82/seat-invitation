/**
 * Per-event organizer-identity overrides — the EFFECTIVE identity
 * (Phase 4, Direction 1+2, O5).
 *
 * CANONICAL HOME (step 1, 1g): this file lives in src/lib/shared/.
 * It was src/features/organizer/identity-resolution.ts, promoted
 * because the settings section is a client component and importing
 * the resolver through the feature index pulled the server barrel
 * (event-overrides.ts -> db -> pg) into the client bundle, breaking
 * the production build ("Can't resolve 'tls'"). Pure: no node
 * imports, no database. The feature's public index re-exports every
 * name below unchanged, so "@/features/organizer" keeps working as
 * the public surface for server callers; import from shared only
 * when the importer is a client component (or other shared code).
 *
 * Pure and client-safe: no node imports, no database. The guest
 * surfaces (invitation + entry card), the Settings preview and the
 * tests all share this resolver, so a name shown in one place reads
 * the same in the others. Anything that touches the database lives
 * in event-overrides.ts (this feature), never here.
 *
 * PRECEDENCE (proposal §2b, decisions D3/D5-as-revised/D7):
 *   event override > organizer default > venue theme > built-in
 *   default (gold #C9A227).
 * The accent has no per-event override in O5 — the event's own
 * theme_override is a full theme and already wins over the accent
 * (see effectiveTheme in src/lib/types.ts, which applies the
 * accent only when there is no theme override). The resolver below
 * therefore passes the profile accent through untouched.
 *
 * NAME PAIR RULE (D7, read strictly): when EITHER override name
 * field is set, the override pair IS this event's name — the
 * profile's names do not mix in. A custom English name with no
 * custom Arabic name shows the English name in Arabic, as typed
 * (the O4 fallback rule), and a later profile change never
 * retro-changes it. Only when NEITHER override name is set does
 * the profile pair answer.
 *
 * MARK (coordinator decision, O5; AMENDED by decision (b),
 * locked 2026-12-08): a SELECTION, not an upload — 'default'
 * (the organizer default: logo or monogram), 'monogram' (monogram
 * only), 'none' (hidden). The mark RENDERS SMALL on the guest
 * invitation and entry card, adjacent to the host line at
 * host-line/eyebrow scale (see OrganizerMark) — never at seal
 * scale. The resolved mark carries its bytes (`logo`, the data URL,
 * only when the mark IS the logo) so the guest surfaces can render
 * it without a second read; a mark that cannot render ('logo' with
 * no logo bytes, 'monogram' with no name) degrades to 'none',
 * never to a broken image or an empty circle.
 *
 * SHOW (D7 + per-event hide): override show > profile show >
 * shown. A hidden identity resolves to null — the guest surface
 * falls back to today's per-event rendering, exactly as if no
 * profile existed.
 */
import {
  organizerMonogram,
  type OrganizerNameFields,
} from "@/lib/shared/organizer-identity";
import type { PublicOrganizerProfile } from "./organizer-profile";

/** One row of event_identity_overrides — NULL in every field = "use organizer default". */
export interface EventIdentityOverride {
  /** 1 = show, 0 = hide, null = the profile's switch. */
  showOnInvitations: boolean | null;
  /** Custom host name for this event (EN), or null = organizer default. */
  displayName: string | null;
  /** Custom host name for this event (AR), or null = organizer default. */
  displayNameAr: string | null;
  /** 'default' | 'monogram' | 'none', or null = organizer default. */
  markMode: "default" | "monogram" | "none" | null;
}

/** The effective mark kind, after precedence and degradation. */
export type EffectiveMark = "logo" | "monogram" | "none";

/**
 * What a guest surface may show: the effective names (both
 * scripts), the effective accent, the effective mark kind — and
 * whether the host line renders at all. No contact, no account id,
 * no email — the `publicEvent()` stripping precedent, applied to
 * the resolved identity (the O4 PublicOrganizerProfile precedent).
 * The logo bytes DO ride here, and only here: decision (b) puts
 * the organizer's public brand mark on the guest surfaces, so the
 * bytes have to reach the guest — `logo` is the data URL when the
 * mark IS the logo, null otherwise (monogram / none / no logo).
 * The client resolves the per-language name from the pair with
 * resolveDisplayName (src/lib/shared/organizer-identity.ts), so the
 * fallback flag still tells the host UI when the shown value is
 * the other script.
 */
export interface EffectiveOrganizerIdentity extends OrganizerNameFields {
  /** False never reaches a guest surface: resolve returns null instead. */
  showLine: true;
  /** "#RRGGBB", or null = gold. */
  accent: string | null;
  mark: EffectiveMark;
  hasLogo: boolean;
  /**
   * The logo data URL to render, or null. Set ONLY when
   * mark === "logo" — a monogram / hidden mark carries no bytes,
   * so a stale logo can never leak onto a surface that resolved
   * to something else.
   */
  logo: string | null;
}

/**
 * The mark precedence table (step 1, 1a — data, not branches).
 * One ordered candidate list per mark mode; the first candidate whose
 * requirement is met wins. Every list ends in an unconditional 'none',
 * so the table is total: no mode can fall through.
 *
 * - 'none' hides the mark outright.
 * - 'monogram' shows the monogram when a name exists to take it from.
 * - 'default' (the organizer default) shows the logo when one exists
 *   AND its bytes are present — a profile that claims a logo
 *   (hasLogo) but carries no bytes degrades to the monogram instead
 *   of a mark that could never render — else the monogram, else none.
 */
type MarkRequirement = "logo" | "monogram" | "any";

const MARK_PRECEDENCE: Record<
  "default" | "monogram" | "none",
  Array<{ mark: EffectiveMark; requires: MarkRequirement }>
> = {
  none: [{ mark: "none", requires: "any" }],
  monogram: [
    { mark: "monogram", requires: "monogram" },
    { mark: "none", requires: "any" },
  ],
  default: [
    { mark: "logo", requires: "logo" },
    { mark: "monogram", requires: "monogram" },
    { mark: "none", requires: "any" },
  ],
};

/**
 * The effective mark for one mark mode, from the precedence table.
 * `hasLogo` = a logo exists AND its bytes are present; `hasMonogram` =
 * the resolved name yields a monogram letter. The table decides; this
 * function only walks it.
 */
export function resolveMark(
  mode: "default" | "monogram" | "none",
  hasLogo: boolean,
  hasMonogram: boolean,
): EffectiveMark {
  for (const candidate of MARK_PRECEDENCE[mode]) {
    if (candidate.requires === "any") return candidate.mark;
    if (candidate.requires === "logo" && hasLogo) return candidate.mark;
    if (candidate.requires === "monogram" && hasMonogram) return candidate.mark;
  }
  return "none";
}

/**
 * The effective identity for one event, or null when no host line
 * renders: no profile, no name anywhere, the profile switch OFF
 * with no override, or the per-event hide. Null is the "fall back
 * to today's per-event rendering" signal — the guest surfaces
 * render exactly as they did before O5.
 */
export function resolveEffectiveIdentity(
  profile: PublicOrganizerProfile | null,
  override: EventIdentityOverride | null,
): EffectiveOrganizerIdentity | null {
  if (!profile) return null;
  const showLine = override?.showOnInvitations ?? profile.showOnInvitations;
  if (!showLine) return null;

  // The name pair: the override pair wins whole when either side
  // is set; otherwise the profile pair answers (see the file
  // header — the pair never mixes override + profile).
  const overrideHasName =
    override !== null &&
    (override.displayName !== null || override.displayNameAr !== null);
  const names: OrganizerNameFields = overrideHasName
    ? {
        displayName: override.displayName,
        displayNameAr: override.displayNameAr,
        organizationName: null,
        organizationNameAr: null,
      }
    : {
        displayName: profile.displayName,
        displayNameAr: profile.displayNameAr,
        organizationName: profile.organizationName,
        organizationNameAr: profile.organizationNameAr,
      };
  // No name anywhere (no display, no organization) = no host line
  // to render — "Hosted by" with no name is worse than no line.
  if (
    names.displayName === null &&
    names.displayNameAr === null &&
    names.organizationName === null &&
    names.organizationNameAr === null
  ) {
    return null;
  }

  // The mark: the mode comes from the override, defaulting to the
  // organizer default; the table resolves it. A mark that cannot
  // render ('logo' with no logo bytes, 'monogram' with no name)
  // degrades to 'none' — never to a broken image or an empty
  // circle. The no-name case returned null above, so the monogram
  // degradation is unreachable in practice; the table keeps it
  // explicit instead of implied.
  const mark = resolveMark(
    override?.markMode ?? "default",
    profile.hasLogo && profile.logo !== null,
    organizerMonogram(names, "en") !== null,
  );

  return {
    ...names,
    showLine: true,
    accent: profile.colours?.accent ?? null,
    mark,
    hasLogo: profile.hasLogo,
    // The bytes ride ONLY when the mark is the logo — a monogram
    // or hidden mark carries nothing, so the guest surface can
    // never render a logo the precedence did not choose.
    logo: mark === "logo" ? profile.logo : null,
  };
}
