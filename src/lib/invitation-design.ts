/**
 * InvitationDesign — S3 foundation (2026-12-17, Global Vision).
 *
 * One revisioned document that human edits in the Studio, the
 * teddy's three design directions and a future MCP client all
 * write — never three parallel shapes. The document owns the
 * design identity (pattern + shape + theme tokens) and the
 * invitation film (photo, place, programme, sections); event
 * content (names, date, invitation text) stays on the event and
 * meets the document in the renderer, so a design change can
 * never rewrite the couple's words.
 *
 * Deterministic-first, zero model dependency: a pattern is
 * allowlisted (agent-design.ts), its theme must match the
 * pattern exactly — no free-form CSS or colours ever enter a
 * document. Applying a direction is a NEW revision behind a
 * hash-bound confirm (the exact head + exact proposal the host
 * saw), never an in-place mutation and never automatic.
 * Revisions are append-only and hash-chained; idempotency keys
 * replay instead of double-writing; audit carries hashes and
 * ids only, never names, text or photos.
 *
 * Persistence (migration 048 + store + API), Studio wiring and
 * the guest renderer switch (guestInvitationSource below) all
 * consume exactly these shapes (docs/invitation-design.md).
 * Tenant isolation and permissions are enforced by
 * authorizeDesignWrite plus the caller's event resolution;
 * agents never bypass either.
 */
import {
  DESIGN_PATTERNS,
  reviewDesignProposal,
  type DesignLayout,
  type DesignMotif,
  type DesignProposal,
  type DesignRitual,
} from "./agent-design";
import { hashBinding } from "./agent-runtime";
import { guestSections } from "./shared/invitation-editor";
import {
  catalogueGuestDesign,
  type GuestDesign,
} from "./shared/guest-design";
import {
  isStudioOccasion,
  studioFilm,
  type StudioDraft,
  type StudioOccasion,
} from "./shared/studio-draft";
import { canTeamEvent } from "./shared/team-permissions";
import {
  resolveWeddingDesign,
  type WeddingDesignId,
} from "./shared/wedding-design";
import {
  validateWeddingFilm,
  type EditorSectionId,
  type WeddingFilm,
} from "./shared/wedding-film";
import type { VenueTheme } from "./types";

export interface InvitationDesignShape {
  ritual: DesignRitual;
  layout: DesignLayout;
  motif: DesignMotif;
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  groundTone: "light" | "dark";
}

export interface InvitationDesignDoc {
  v: 1;
  occasion: StudioOccasion;
  /** Agent pattern identity; null = catalogue design only. */
  patternId: string | null;
  shape: InvitationDesignShape | null;
  /** Pattern theme tokens; null = catalogue theme stands. */
  theme: VenueTheme | null;
  film: WeddingFilm;
}

export type DesignRevisionSource =
  | "human"
  | "agent-direction"
  | "example"
  | "restore";

export interface DesignRevision {
  revision: number;
  parentHash: string | null;
  hash: string;
  source: DesignRevisionSource;
  actorAccountId: string;
  idempotencyKey: string;
  createdAt: string;
  doc: InvitationDesignDoc;
}

export interface DesignWriteMeta {
  actorAccountId: string;
  idempotencyKey: string;
  createdAt: string;
}

export type DesignWriteResult =
  | { ok: true; revision: DesignRevision; replayed: boolean }
  | { ok: false; reason: string };

/** The Studio draft becomes revision 1's document unchanged —
 *  same film the ceremony feed already reads (one engine). */
export function docFromStudioDraft(draft: StudioDraft): InvitationDesignDoc {
  return {
    v: 1,
    occasion: draft.occasion,
    patternId: null,
    shape: null,
    theme: null,
    film: studioFilm(draft),
  };
}

/** Back into Studio-editable fields: a direction the teddy
 *  proposed stays editable by hand, section by section. */
export function docToStudioFields(doc: InvitationDesignDoc): {
  designId: WeddingDesignId;
  place: string;
  program: { time: string; label: string }[];
  hiddenSections: EditorSectionId[];
  coverPhoto: string | null;
} {
  return {
    designId: resolveWeddingDesign(doc.film.designId).id,
    place: doc.film.mapQuery,
    program: doc.film.program.map((r) => ({
      time: r.time,
      label: r.labelEn || r.labelAr,
    })),
    hiddenSections: [...doc.film.hiddenSections],
    coverPhoto: doc.film.coverPhoto?.dataUrl ?? null,
  };
}

const THEME_KEYS = [
  "bg", "surface", "ink", "muted", "gold", "goldDeep", "burgundy",
] as const;

function themeEquals(a: VenueTheme, b: VenueTheme): boolean {
  return THEME_KEYS.every((k) => a[k] === b[k]);
}

/**
 * Total validation of an untrusted document. A pattern must be
 * allowlisted and carry its exact shape and theme; a catalogue
 * document carries neither. Anything free-form refuses.
 */
export function validateInvitationDesignDoc(
  input: unknown,
): { ok: true; doc: InvitationDesignDoc } | { ok: false; reason: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "doc-missing" };
  }
  const raw = input as Record<string, unknown>;
  if (raw.v !== 1) return { ok: false, reason: "doc-version" };
  if (!isStudioOccasion(raw.occasion)) {
    return { ok: false, reason: "occasion-unknown" };
  }
  const film = validateWeddingFilm(raw.film);
  if (!film.ok) return { ok: false, reason: film.reason };

  if (raw.patternId === null || raw.patternId === undefined) {
    if (raw.shape != null || raw.theme != null) {
      return { ok: false, reason: "shape-without-pattern" };
    }
    return {
      ok: true,
      doc: {
        v: 1, occasion: raw.occasion, patternId: null,
        shape: null, theme: null, film: film.film,
      },
    };
  }
  const pattern = DESIGN_PATTERNS.find((p) => p.id === raw.patternId);
  if (!pattern) return { ok: false, reason: "pattern-unknown" };
  const shape = raw.shape as InvitationDesignShape | null;
  if (
    !shape ||
    shape.ritual !== pattern.ritual ||
    shape.layout !== pattern.layout ||
    shape.motif !== pattern.motif ||
    shape.nameStyle !== pattern.nameStyle ||
    shape.seal !== pattern.seal ||
    shape.groundTone !== pattern.groundTone
  ) {
    return { ok: false, reason: "shape-not-pattern" };
  }
  const theme = raw.theme as VenueTheme | null;
  if (!theme || !themeEquals(theme, pattern.theme)) {
    return { ok: false, reason: "theme-not-pattern" };
  }
  return {
    ok: true,
    doc: {
      v: 1,
      occasion: raw.occasion,
      patternId: pattern.id,
      shape: { ...shape },
      theme: { ...theme },
      film: film.film,
    },
  };
}

function revisionHash(
  doc: InvitationDesignDoc,
  parentHash: string | null,
  source: DesignRevisionSource,
  idempotencyKey: string,
): string {
  return hashBinding({ doc, parentHash, source, idempotencyKey });
}

function makeRevision(
  revision: number,
  parentHash: string | null,
  doc: InvitationDesignDoc,
  source: DesignRevisionSource,
  meta: DesignWriteMeta,
): DesignRevision {
  return {
    revision,
    parentHash,
    hash: revisionHash(doc, parentHash, source, meta.idempotencyKey),
    source,
    actorAccountId: meta.actorAccountId,
    idempotencyKey: meta.idempotencyKey,
    createdAt: meta.createdAt,
    doc,
  };
}

function metaProblem(meta: DesignWriteMeta): string | null {
  if (!meta.actorAccountId.trim()) return "actor-missing";
  if (!meta.idempotencyKey.trim()) return "idempotency-key-missing";
  if (Number.isNaN(Date.parse(meta.createdAt))) return "created-at-invalid";
  return null;
}

export function genesisDesignRevision(
  doc: InvitationDesignDoc,
  meta: DesignWriteMeta,
): DesignWriteResult {
  const problem = metaProblem(meta);
  if (problem) return { ok: false, reason: problem };
  const valid = validateInvitationDesignDoc(doc);
  if (!valid.ok) return valid;
  return {
    ok: true,
    replayed: false,
    revision: makeRevision(1, null, valid.doc, "human", meta),
  };
}

/**
 * Append a revision to a known history. The same idempotency
 * key with the same document replays the stored revision; the
 * same key with different content is a conflict, never a
 * silent second write. History is never mutated.
 */
export function appendDesignRevision(
  history: readonly DesignRevision[],
  doc: InvitationDesignDoc,
  meta: DesignWriteMeta & { source: DesignRevisionSource },
): DesignWriteResult {
  const problem = metaProblem(meta);
  if (problem) return { ok: false, reason: problem };
  if (history.length === 0) return { ok: false, reason: "no-genesis" };
  const valid = validateInvitationDesignDoc(doc);
  if (!valid.ok) return valid;
  const head = history[history.length - 1];
  const candidate = makeRevision(
    head.revision + 1,
    head.hash,
    valid.doc,
    meta.source,
    meta,
  );
  const prior = history.find(
    (r) => r.idempotencyKey === meta.idempotencyKey,
  );
  if (prior) {
    // Replay only when the key was bound to this exact write:
    // same parent, same source, same document hash.
    const bound = revisionHash(
      valid.doc,
      prior.parentHash,
      meta.source,
      meta.idempotencyKey,
    );
    if (bound === prior.hash && prior.source === meta.source) {
      return { ok: true, revision: prior, replayed: true };
    }
    return { ok: false, reason: "idempotency-conflict" };
  }
  return { ok: true, revision: candidate, replayed: false };
}

/**
 * The hash the host confirms: bound to the exact head revision
 * and the exact proposal previewed. It fits nothing else — not
 * another head, not another direction.
 */
export function designDirectionConfirmHash(
  head: DesignRevision,
  proposal: DesignProposal,
): string {
  return hashBinding({
    headHash: head.hash,
    patternId: proposal.patternId,
    shapeSignature: proposal.shapeSignature,
    theme: proposal.tokens.theme,
  });
}

/**
 * Apply one of the three directions as a new version. The
 * proposal must pass its own review, the confirm hash must
 * match what was previewed, and the couple's content (photo,
 * place, programme, sections) survives untouched.
 */
export function applyDesignDirection(
  head: DesignRevision,
  proposal: DesignProposal,
  meta: DesignWriteMeta & { confirmHash: string },
): DesignWriteResult {
  const problem = metaProblem(meta);
  if (problem) return { ok: false, reason: problem };
  if (proposal.autoApply || !proposal.requiresHumanAction) {
    return { ok: false, reason: "not-approval-bound" };
  }
  const review = reviewDesignProposal(proposal, head.doc.film.designId);
  if (!review.ok) return { ok: false, reason: review.issues[0] };
  if (meta.confirmHash !== designDirectionConfirmHash(head, proposal)) {
    return { ok: false, reason: "confirm-hash-mismatch" };
  }
  const doc: InvitationDesignDoc = {
    ...head.doc,
    patternId: proposal.patternId,
    shape: {
      ritual: proposal.ritual,
      layout: proposal.layout,
      motif: proposal.motif,
      nameStyle: proposal.nameStyle,
      seal: proposal.seal,
      groundTone: proposal.groundTone,
    },
    theme: { ...proposal.tokens.theme },
    film: {
      ...head.doc.film,
      designId: proposal.catalogueId ?? head.doc.film.designId,
    },
  };
  return appendDesignRevision([head], doc, {
    ...meta,
    source: "agent-direction",
  });
}

export interface InvitationDesignView {
  names: string;
  date: string;
  text: string;
  place: string;
  coverPhoto: string | null;
  sections: EditorSectionId[];
  program: { time: string; labelEn: string; labelAr: string }[];
  theme: VenueTheme;
  ritual: DesignRitual;
  layout: DesignLayout;
  motif: DesignMotif;
  nameStyle: "script" | "serif" | "modern";
  seal: "round" | "square";
  groundTone: "light" | "dark";
}

/**
 * The renderer: document + event content → what guests read.
 * No-ghost sections via the same guestSections law the
 * ceremony feed uses; a catalogue document renders its
 * catalogue shape, a pattern document its pattern shape.
 */
export function renderInvitationDesign(
  doc: InvitationDesignDoc,
  content: { names: string; date: string; inviteText: string },
): InvitationDesignView {
  const catalogue = DESIGN_PATTERNS.find(
    (p) => p.catalogueId !== null && p.catalogueId === doc.film.designId,
  );
  const shape: InvitationDesignShape = doc.shape ??
    (catalogue
      ? {
          ritual: catalogue.ritual,
          layout: catalogue.layout,
          motif: catalogue.motif,
          nameStyle: catalogue.nameStyle,
          seal: catalogue.seal,
          groundTone: catalogue.groundTone,
        }
      : {
          ritual: "tap-the-seal",
          layout: "centered-arch",
          motif: "arch",
          nameStyle: "script",
          seal: "round",
          groundTone: "light",
        });
  return {
    names: content.names,
    date: content.date,
    text: content.inviteText,
    place: doc.film.mapQuery,
    coverPhoto: doc.film.coverPhoto?.dataUrl ?? null,
    sections: guestSections(doc.film, {
      hasVenue: doc.film.mapQuery.trim() !== "",
      countdownLive: content.date !== "",
    }),
    program: doc.film.program,
    // Non-wedding doc without a confirmed pattern theme wears
    // the house theme, never a wedding catalogue palette.
    theme: doc.theme ?? (doc.occasion === "wedding"
      ? resolveWeddingDesign(doc.film.designId).theme
      : resolveWeddingDesign(null).theme),
    ...shape,
  };
}

export interface GuestInvitationSource {
  film: WeddingFilm | null;
  design: GuestDesign | null;
}

/**
 * The guest renderer switch (S3 step 4): what a guest actually
 * opens, from the head revision and the live film row.
 *
 * Merge law — one interconnected system, never two truths:
 * - Content and switches come from the LIVE film row when it
 *   exists: editor autosave, the film on/off switch and the
 *   showInCeremony privacy switch take effect immediately, even
 *   after a design version exists. A saved version must never
 *   resurrect words the host edited away or content they hid.
 * - Design identity comes from the head revision's pattern
 *   (shape + theme) while the live film design is still the one
 *   that direction left behind — the same keepPattern law the
 *   editor panel uses. Hand-picking a different catalogue design
 *   drops the pattern; the catalogue look stands.
 * - No pattern: the catalogue identity of the film's designId,
 *   so the default ceremony wears the chosen look too. No
 *   designId: null — the house look, byte-for-byte as before.
 * - No live film row: the head revision's film stands (a design
 *   saved through the API is a real invitation). Neither: null,
 *   exactly today's behaviour.
 * Deterministic, no model, no guest data in or out.
 */
export function guestInvitationSource(
  headDoc: InvitationDesignDoc | null,
  liveFilm: WeddingFilm | null,
  occasion?: string | null,
): GuestInvitationSource {
  const film = liveFilm ?? headDoc?.film ?? null;
  if (!film) return { film: null, design: null };
  if (
    headDoc?.patternId && headDoc.shape && headDoc.theme
    && headDoc.film.designId === film.designId
  ) {
    return {
      film,
      design: { theme: { ...headDoc.theme }, shape: { ...headDoc.shape } },
    };
  }
  // Coherence36: no confirmed pattern = no wedding catalogue
  // palette on a non-wedding ceremony, including already-
  // published garden-dusk/quiet-line films from the old
  // defaults. The occasion (event type, else the head doc's)
  // decides; unknown occasion keeps the wedding behaviour
  // existing callers/tests rely on.
  const occ = occasion ?? headDoc?.occasion ?? null;
  if (occ && occ !== "wedding") return { film, design: null };
  return { film, design: catalogueGuestDesign(film.designId) };
}

/**
 * Who may write a design: the owning account, or a team member
 * whose role may manage this event. Deny by default; the
 * caller resolves the role inside the event's tenant, so a
 * role from another account's event means nothing here.
 */
export function authorizeDesignWrite(input: {
  actorAccountId: string;
  ownerAccountId: string | null;
  role: unknown;
}): boolean {
  if (!input.actorAccountId.trim()) return false;
  if (input.ownerAccountId && input.actorAccountId === input.ownerAccountId) {
    return true;
  }
  return canTeamEvent(input.role, "manage");
}

/** Audit shape: hashes and ids only — never guest or couple data. */
export function designAuditEvent(revision: DesignRevision): {
  type: "invitation-design.revision";
  revision: number;
  hash: string;
  parentHash: string | null;
  source: DesignRevisionSource;
  actorAccountId: string;
  createdAt: string;
} {
  return {
    type: "invitation-design.revision",
    revision: revision.revision,
    hash: revision.hash,
    parentHash: revision.parentHash,
    source: revision.source,
    actorAccountId: revision.actorAccountId,
    createdAt: revision.createdAt,
  };
}
