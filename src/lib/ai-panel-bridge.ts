/**
 * AI panel bridge (shared, `src/lib` — never imports a feature).
 *
 * The panel lives in `src/features/ai-assistant/`; the event forms
 * live in `src/components/`. Shared code may not import a feature
 * and features compose at the app level, so the two sides meet
 * here, in a tiny module-level pub/sub:
 *
 * - The creation form publishes its typed preview facts (name /
 *   date / venue / meals) so the panel can draft before the event
 *   is saved; the provider subscribes and sends the latest facts
 *   with a preview-scope request.
 * - A form registers an approve handler (invitation / thank-you
 *   land in the invite-text field) and a view handler (focus/scroll
 *   to the field). The panel dispatches through the bridge; the
 *   first handler returning true wins. Only one form is mounted at
 *   a time, so this is a single-slot handshake, not a bus.
 *
 * Nothing here touches the network, the DB, or any secret. The
 * reminder composer fetches its own guest rows on demand (existing
 * event GET), never through this bridge.
 */
export interface AiPanelPreviewFacts {
  name: string;
  date: string;
  venueName?: string | null;
  mealOptions?: string[];
  /** Studio draft facts (S4): occasion + current look, so the
   *  teddy taste flow ranks against the draft the host sees.
   *  `name` carries the draft name or the labelled sample. */
  occasion?: string;
  designId?: string | null;
  patternId?: string | null;
  place?: string;
}

/**
 * Assistant → form prefill (the manual path, D-EC1 §5.8). When
 * the AI cannot finish, [Create it yourself] closes the panel
 * and opens /events/new with the collected slots pre-filled —
 * the host never starts from zero. This is a SEPARATE one-shot
 * slot from the live preview facts above: the form publishes
 * its own facts as the host types, so a prefill must not be
 * confused with them (a stale live fact would pre-fill a fresh
 * form — v1.5 P1-1: name and date start empty). `take` consumes
 * the slot exactly once; a form that never mounts drops it.
 */
export interface AiPanelPrefill {
  name: string;
  /** Full ISO datetime; the form slices it to its own shape. */
  date: string;
  venueId?: string | null;
  venueName?: string | null;
  noHall?: boolean;
  mealOptions?: string[];
  mealOptionsAr?: string[];
  linkMode?: "private" | "general";
  doorMode?: "qr" | "name-list";
  eventType?: string;
}

let pendingPrefill: AiPanelPrefill | null = null;

export function publishAiPanelPrefill(facts: AiPanelPrefill): void {
  pendingPrefill = facts;
}

export function takeAiPanelPrefill(): AiPanelPrefill | null {
  const facts = pendingPrefill;
  pendingPrefill = null;
  return facts;
}

export type AiPanelApproveKind =
  | "invitation"
  | "reminder"
  | "thank-you"
  | "note"
  | "story"
  | "programme";

export type AiPanelApproveHandler = (kind: AiPanelApproveKind, text: string) => boolean;
export type AiPanelViewHandler = (kind: AiPanelApproveKind) => boolean;

let currentFacts: AiPanelPreviewFacts | null = null;
const factsSubscribers = new Set<(facts: AiPanelPreviewFacts | null) => void>();
const approveHandlers = new Set<AiPanelApproveHandler>();
const viewHandlers = new Set<AiPanelViewHandler>();

export function publishAiPanelPreviewFacts(facts: AiPanelPreviewFacts): void {
  currentFacts = facts;
  for (const fn of factsSubscribers) fn(facts);
}

export function getAiPanelPreviewFacts(): AiPanelPreviewFacts | null {
  return currentFacts;
}

export function subscribeAiPanelPreviewFacts(
  fn: (facts: AiPanelPreviewFacts | null) => void,
): () => void {
  factsSubscribers.add(fn);
  fn(currentFacts);
  return () => {
    factsSubscribers.delete(fn);
  };
}

export function registerAiPanelApproveHandler(fn: AiPanelApproveHandler): () => void {
  approveHandlers.add(fn);
  return () => {
    approveHandlers.delete(fn);
  };
}

export function dispatchAiPanelApprove(kind: AiPanelApproveKind, text: string): boolean {
  // Innermost first: the editor mounts inside settings, and its
  // story/programme/thank-you fields are more specific than the
  // settings form's invite-field fallback (Slice C).
  for (const fn of [...approveHandlers].reverse()) {
    if (fn(kind, text)) return true;
  }
  return false;
}

export function registerAiPanelViewHandler(fn: AiPanelViewHandler): () => void {
  viewHandlers.add(fn);
  return () => {
    viewHandlers.delete(fn);
  };
}

export function dispatchAiPanelView(kind: AiPanelApproveKind): boolean {
  for (const fn of [...viewHandlers].reverse()) {
    if (fn(kind)) return true;
  }
  return false;
}

/**
 * Teddy design taste (S4) — two one-slot handshakes, same law as
 * approve/view above:
 * - Studio registers a design handler: a direction confirmed in
 *   the teddy panel lands in the local draft (patternId +
 *   catalogue designId). No handler (events/new, editor) = the
 *   leaf never offers the Studio path.
 * - The editor subscribes to design-applied: after the teddy
 *   applies a hash-bound direction, the directions panel refreshes
 *   its head and the editor syncs a catalogue design into the
 *   film guests read — preview stays truth behind the panel.
 * Nothing here touches the network, the DB, or any secret; taste
 * text never crosses this bridge.
 */
export interface AiDesignChoice {
  patternId: string;
  catalogueId: string | null;
}

export type AiDesignHandler = (choice: AiDesignChoice) => boolean;
const designHandlers = new Set<AiDesignHandler>();

export function registerAiDesignHandler(fn: AiDesignHandler): () => void {
  designHandlers.add(fn);
  return () => {
    designHandlers.delete(fn);
  };
}

export function dispatchAiDesignChoice(choice: AiDesignChoice): boolean {
  for (const fn of [...designHandlers].reverse()) {
    if (fn(choice)) return true;
  }
  return false;
}

export interface AiDesignApplied {
  eventId: string;
  patternId: string;
  catalogueId: string | null;
}

const designAppliedSubscribers = new Set<(applied: AiDesignApplied) => void>();

export function subscribeAiDesignApplied(
  fn: (applied: AiDesignApplied) => void,
): () => void {
  designAppliedSubscribers.add(fn);
  return () => {
    designAppliedSubscribers.delete(fn);
  };
}

export function publishAiDesignApplied(applied: AiDesignApplied): void {
  for (const fn of designAppliedSubscribers) fn(applied);
}
