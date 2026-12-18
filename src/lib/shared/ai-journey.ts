/**
 * AI in the organizer journey (Slice J) — pure entry rules.
 *
 * The assistant already existed (writing drafts, organizer query,
 * AI event creation, night producer) but lived behind one floating
 * icon, so an organizer could run a whole night without ever
 * learning it was there. This module decides which of those real
 * capabilities get a named, visible entry on the two surfaces an
 * organizer actually walks: account home, then the event dashboard
 * (the night). It invents no capability: every entry is gated by
 * the same server capabilities the panel-context route already
 * returns, so demo (writing only — sample counts never answer),
 * deputy and anonymous (invisible) rules hold exactly as before.
 *
 * Persona-true order: on the dashboard the night leads (producer
 * verb first, only when a deterministic count says one exists —
 * silence otherwise), then ask, then write, then create another.
 * On home, starting leads: create, ask, write. Nothing here sends
 * anything; entries open the panel or jump to the owning section.
 */
export type AiJourneyScope = "home" | "dashboard";
export type AiJourneyKind = "producer" | "create" | "query" | "writing";

export interface AiJourneyCapabilities {
  writing: boolean;
  query: boolean;
  create: boolean;
  producer: boolean;
  /** Teddy design taste (S4): server-decided, absent = never promised. */
  design?: boolean;
}

export interface AiJourneyEntry {
  kind: AiJourneyKind;
  /** Deterministic count for the producer entry; null otherwise. */
  count: number | null;
}

export function aiJourneyEntries(input: {
  scope: AiJourneyScope;
  /** Server visibility verdict (panel-context). False = deputy/anon. */
  visible: boolean;
  isDemo?: boolean;
  capabilities?: AiJourneyCapabilities;
  /** Real needs right now (home needs / producer cards). 0 = silent. */
  producerCount: number;
}): AiJourneyEntry[] {
  const cap = input.capabilities;
  if (!input.visible || !cap) return [];
  const entry = (kind: AiJourneyKind): AiJourneyEntry => ({
    kind,
    count: kind === "producer" ? input.producerCount : null,
  });
  // Demo: writing only, whatever count a caller passes — sample
  // guests must never feed a producer/query promise (D-AI6).
  if (input.isDemo) return cap.writing ? [entry("writing")] : [];
  const producer =
    input.producerCount > 0 && (cap.producer || input.scope === "home")
      ? [entry("producer")]
      : [];
  const create = cap.create ? [entry("create")] : [];
  const query = cap.query ? [entry("query")] : [];
  const writing = cap.writing ? [entry("writing")] : [];
  return input.scope === "home"
    ? [...producer, ...create, ...query, ...writing]
    : [...producer, ...query, ...writing, ...create];
}

/**
 * Panel starter chips (usefulness round) — the panel used to teach
 * only create + writing, so organizer query (Stage 3) was invisible
 * unless the host guessed a question. Chips now name the three
 * jobs in persona order per page, gated by the same server
 * capabilities: demo = writing only (sample counts never answer),
 * unknown capabilities never promise query. Keys only — copy lives
 * in the dictionaries, reused, no new strings. A chip tap asks the
 * assistant; nothing is sent to guests.
 */
export type AiPanelPageKind =
  | "home" | "dashboard" | "new" | "studio" | "settings" | "guests" | "duplicate";

export function aiPanelChipKeys(input: {
  pageKind: AiPanelPageKind;
  capabilities?: AiJourneyCapabilities;
  isDemo?: boolean;
}): string[] {
  const cap = input.capabilities;
  const writing = cap ? cap.writing : true;
  const query = Boolean(cap?.query) && !input.isDemo;
  const create = (cap ? cap.create : !input.isDemo) && !input.isDemo;
  const q = query ? ["aiJourneyQueryChip"] : [];
  // S4: design is a real teddy operation, not a chat prompt — the
  // chip opens taste mode in the panel. Unknown/demo never promise it.
  const design = Boolean(cap?.design) && !input.isDemo
    ? ["aiPanelChipDesignLook"] : [];
  const w = (key: string) => (writing ? [key] : []);
  const c = (key: string) => (create ? [key] : []);
  switch (input.pageKind) {
    case "home":
      return [...c("aiCreateChipCreateEvent"), ...q, ...w("aiPanelChipHomeInvitation")];
    case "dashboard":
      return [...q, ...w("aiPanelChipDashReminder"), ...c("aiCreateChipCreateAnother")];
    case "guests":
      return [...q, ...w("aiPanelChipGuestsReminder"), ...c("aiCreateChipCreateAnother")];
    case "settings":
      // S4: design leads in the editor — describing the night and
      // confirming a direction is the teddy's real operation here.
      // Then the editor's own drafts (invitation, story,
      // programme); thank-you stays reachable by asking and in the
      // editor strip. Five chips is the choice diet.
      return [
        ...design,
        ...w("aiPanelChipSettingsInvitation"),
        ...w("aiPanelChipEditorStory"),
        ...w("aiPanelChipEditorProgramme"),
        ...q,
      ].slice(0, 5);
    case "studio":
      // Studio draft on device: design the look first, then words.
      // (events/new keeps "new" and never promises design — no
      // draft design handler lives there.)
      return [
        ...design,
        ...w("aiPanelChipNewInvitation"),
        ...w("aiPanelChipNewVenue"),
        ...w("aiPanelChipNewDressCode"),
      ];
    case "new":
      return [
        ...c("aiCreateChipCreateEvent"),
        ...w("aiPanelChipNewInvitation"),
        ...w("aiPanelChipNewVenue"),
        ...w("aiPanelChipNewDressCode"),
      ];
    case "duplicate":
      return [...c("aiCreateChipCreateAnother"), ...w("aiPanelChipNewInvitation")];
  }
}
