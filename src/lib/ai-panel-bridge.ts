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
}

export type AiPanelApproveKind = "invitation" | "reminder" | "thank-you" | "note";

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
  for (const fn of approveHandlers) {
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
  for (const fn of viewHandlers) {
    if (fn(kind)) return true;
  }
  return false;
}
