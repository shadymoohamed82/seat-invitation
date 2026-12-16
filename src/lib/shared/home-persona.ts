/**
 * Signed-in /home persona — pure leaf (client-safe).
 *
 * Persona-true defaults (skill: persona-true-defaults): a couple or
 * a family must not land in the organizer's business world
 * (Clients / Team / Repeat), and an organizer, company, conference
 * or hall owner must keep those tools. Presentation branches on
 * the persona; capability never does — every tool stays reachable
 * (see resolveHomeView's deliberate override), nothing is removed
 * from the account, and no feature flag is involved.
 *
 * Derivation is honest — only from what the account itself shows:
 *
 * - Business, when any explicit business signal exists:
 *   a company/conference event type (annual-dinner, conference),
 *   a client label the host typed on an event, a hall the account
 *   saved as its own asset, an organization name on its profile,
 *   or events shared with it as a team member. Any one of these
 *   means "runs events for others / as a business", even beside
 *   personal occasions (a wedding planner's weddings are business
 *   once they label a client, name their organization, save a
 *   hall, or work in a team).
 * - Personal, when every event the account owns is a couple/family
 *   occasion (wedding, engagement, katb kitab, henna, birthday,
 *   graduation, baby shower — CONFIRMATION_OCCASIONS) and no
 *   business signal exists. Count never decides: engagement +
 *   henna + wedding is still one couple; a birthday every year is
 *   still one family.
 * - Starter, when there is nothing honest to derive from: no
 *   events yet, or only unlabelled types (custom, standing
 *   reception, open house, or a legacy event with no recorded
 *   type). Starter renders the same calm home as personal with
 *   neutral copy — it never claims the account is a couple, and
 *   never opens with empty Clients/Team/Repeat shells. The first
 *   event (or any business signal) settles the variant by itself.
 */
import { CONFIRMATION_OCCASIONS } from "./persona-defaults";

export type HomePersona = "personal" | "business" | "starter";

/** Event types that are a business by their own nature. */
export const BUSINESS_EVENT_TYPES: readonly string[] = [
  "annual-dinner",
  "conference",
];

export interface HomePersonaInput {
  /** The account's own events (demo already excluded by the caller). */
  events: readonly {
    eventType: string | null | undefined;
    clientLabel?: string | null | undefined;
  }[];
  /** The account saved at least one hall as its own asset. */
  hasOwnHalls: boolean;
  /** The profile carries an organization name (either language). */
  hasOrganization: boolean;
  /** Team events are shared with this account. */
  hasSharedEvents: boolean;
}

export function deriveHomePersona(input: HomePersonaInput): HomePersona {
  const businessSignal =
    input.hasOwnHalls ||
    input.hasOrganization ||
    input.hasSharedEvents ||
    input.events.some(
      (e) =>
        (e.eventType != null && BUSINESS_EVENT_TYPES.includes(e.eventType)) ||
        (e.clientLabel != null && e.clientLabel.trim().length > 0),
    );
  if (businessSignal) return "business";

  const personal =
    input.events.length > 0 &&
    input.events.every(
      (e) => e.eventType != null && CONFIRMATION_OCCASIONS.includes(e.eventType),
    );
  return personal ? "personal" : "starter";
}

/**
 * Everything available, nothing forced: `?view=business` is the
 * deliberate one-tap door from the calm home into the organizer
 * tools (a planner whose weddings carry no client label yet can
 * open Clients/Team/Repeat and label an event there, after which
 * the derivation itself reads business). `?view=personal` is the
 * same door back for a business account that wants the calm home.
 * It changes presentation for this visit only — nothing is stored,
 * no capability is granted or taken away, and an unrecognised
 * value is ignored rather than guessed at.
 */
export function resolveHomeView(
  persona: HomePersona,
  requested: string | null | undefined,
): "personal" | "business" {
  if (requested === "business") return "business";
  if (requested === "personal") return "personal";
  return persona === "business" ? "business" : "personal";
}
