/**
 * S3 foundation — InvitationDesign document + revisions +
 * renderer, checks defined before code (2026-12-17). One
 * revisioned document human edits, the teddy's three directions
 * and a future MCP client all write; deterministic-first, no
 * model dependency; apply-as-new-version behind a hash-bound
 * confirm; tenant isolation / permissions / audit / idempotency
 * preserved. Persistence (migration + API + guest switch) is the
 * named next slice — this core is what it will store, unchanged.
 */
import { describe, expect, it } from "vitest";
import {
  appendDesignRevision,
  applyDesignDirection,
  authorizeDesignWrite,
  designAuditEvent,
  designDirectionConfirmHash,
  docFromStudioDraft,
  docToStudioFields,
  genesisDesignRevision,
  renderInvitationDesign,
  validateInvitationDesignDoc,
} from "@/lib/invitation-design";
import { proposeDesigns } from "@/lib/agent-design";
import {
  defaultStudioDraft,
  studioFilm,
} from "@/lib/shared/studio-draft";

const NOW = "2026-12-17T20:00:00.000Z";
const meta = (key: string) => ({
  actorAccountId: "acct-owner",
  idempotencyKey: key,
  createdAt: NOW,
});

function weddingDoc() {
  const draft = {
    ...defaultStudioDraft("wedding", Date.parse(NOW)),
    name: "Layla & Omar",
    date: "2027-06-12T19:00",
    place: "The Palm Court, Cairo",
    inviteText: "We cannot wait to celebrate with you.",
    program: [{ time: "19:00", label: "Welcome" }],
  };
  return { draft, doc: docFromStudioDraft(draft) };
}

describe("the document", () => {
  it("is built from the Studio draft and round-trips back to Studio fields", () => {
    const { draft, doc } = weddingDoc();
    expect(doc.v).toBe(1);
    expect(doc.occasion).toBe("wedding");
    expect(doc.film).toEqual(studioFilm(draft));
    const fields = docToStudioFields(doc);
    expect(fields.designId).toBe(draft.designId);
    expect(fields.place).toBe(draft.place);
    expect(fields.program).toEqual(draft.program);
    expect(fields.hiddenSections).toEqual(draft.hiddenSections);
  });

  it("validates totally: unknown pattern, free-form theme, bad film refuse", () => {
    const { doc } = weddingDoc();
    expect(validateInvitationDesignDoc(doc).ok).toBe(true);
    expect(
      validateInvitationDesignDoc({ ...doc, patternId: "invented" }).ok,
    ).toBe(false);
    expect(
      validateInvitationDesignDoc({
        ...doc,
        theme: { bg: "#000000" },
      }).ok,
    ).toBe(false);
    expect(
      validateInvitationDesignDoc({ ...doc, film: { designId: "nope" } }).ok,
    ).toBe(false);
    expect(validateInvitationDesignDoc(null).ok).toBe(false);
    expect(validateInvitationDesignDoc({ ...doc, v: 2 }).ok).toBe(false);
  });
});

describe("revisions — append-only, hash-chained, idempotent", () => {
  it("genesis then append chains parent hashes and never mutates", () => {
    const { doc } = weddingDoc();
    const r1 = genesisDesignRevision(doc, meta("k1"));
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.revision.revision).toBe(1);
    expect(r1.revision.parentHash).toBeNull();
    expect(r1.revision.hash).toMatch(/^[0-9a-f]{64}$/);

    const edited = {
      ...doc,
      film: { ...doc.film, designId: "quiet-line" as const },
    };
    const r2 = appendDesignRevision([r1.revision], edited, {
      ...meta("k2"),
      source: "human",
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.revision.revision).toBe(2);
    expect(r2.revision.parentHash).toBe(r1.revision.hash);
    expect(r2.revision.hash).not.toBe(r1.revision.hash);
    expect(r1.revision.doc.film.designId).not.toBe("quiet-line");
  });

  it("same idempotency key + same document replays; different refuses", () => {
    const { doc } = weddingDoc();
    const r1 = genesisDesignRevision(doc, meta("k1"));
    if (!r1.ok) throw new Error("genesis");
    const edited = {
      ...doc,
      film: { ...doc.film, designId: "quiet-line" as const },
    };
    const first = appendDesignRevision([r1.revision], edited, {
      ...meta("k2"),
      source: "human",
    });
    if (!first.ok) throw new Error("append");
    const replay = appendDesignRevision([r1.revision, first.revision], edited, {
      ...meta("k2"),
      source: "human",
    });
    expect(replay.ok && replay.revision.hash).toBe(first.revision.hash);
    expect(replay.ok && replay.replayed).toBe(true);
    const conflict = appendDesignRevision(
      [r1.revision, first.revision],
      { ...edited, film: { ...edited.film, mapQuery: "Elsewhere" } },
      { ...meta("k2"), source: "human" },
    );
    // A reused key bound to different content is a conflict the
    // persistence slice must surface, never a silent second write.
    expect(conflict.ok).toBe(false);
  });
});

describe("three directions apply as a new version, hash-bound", () => {
  it("propose → confirm exact hash → new revision, still Studio-editable", () => {
    const { doc } = weddingDoc();
    const r1 = genesisDesignRevision(doc, meta("k1"));
    if (!r1.ok) throw new Error("genesis");
    const directions = proposeDesigns({
      occasion: "wedding",
      mood: "night",
      currentDesignId: doc.film.designId,
    });
    expect(directions).toHaveLength(3);

    const pick = directions[0];
    const wrong = applyDesignDirection(r1.revision, pick, {
      ...meta("k-dir"),
      confirmHash: "0".repeat(64),
    });
    expect(wrong.ok).toBe(false);

    const confirmHash = designDirectionConfirmHash(r1.revision, pick);
    const applied = applyDesignDirection(r1.revision, pick, {
      ...meta("k-dir"),
      confirmHash,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.revision.revision).toBe(2);
    expect(applied.revision.source).toBe("agent-direction");
    expect(applied.revision.doc.patternId).toBe(pick.patternId);
    expect(applied.revision.doc.theme).toEqual(pick.tokens.theme);
    // Content the couple wrote survives a design change untouched.
    expect(applied.revision.doc.film.program).toEqual(doc.film.program);
    expect(docToStudioFields(applied.revision.doc).place).toBe(
      "The Palm Court, Cairo",
    );
    // The confirm hash is bound to this head: it cannot be
    // replayed onto the next revision.
    const replay = applyDesignDirection(applied.revision, pick, {
      ...meta("k-dir-2"),
      confirmHash,
    });
    expect(replay.ok).toBe(false);
  });
});

describe("renderer — what guests read, no ghost sections", () => {
  it("renders names, sections and theme from the document alone", () => {
    const { doc } = weddingDoc();
    const view = renderInvitationDesign(doc, {
      names: "Layla & Omar",
      date: "2027-06-12T19:00:00.000Z",
      inviteText: "We cannot wait to celebrate with you.",
    });
    expect(view.names).toBe("Layla & Omar");
    expect(view.sections).toContain("programme");
    expect(view.sections).toContain("location");
    expect(view.theme.bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(view.ritual).toBe("tap-the-seal");
    const hidden = renderInvitationDesign(
      { ...doc, film: { ...doc.film, hiddenSections: ["programme"] } },
      { names: "Layla & Omar", date: "", inviteText: "" },
    );
    expect(hidden.sections).not.toContain("programme");
    expect(hidden.sections).not.toContain("countdown");
  });
});

describe("tenant isolation, permissions, audit", () => {
  it("owner writes; team manage writes; viewer and strangers never", () => {
    expect(
      authorizeDesignWrite({
        actorAccountId: "a1",
        ownerAccountId: "a1",
        role: null,
      }),
    ).toBe(true);
    expect(
      authorizeDesignWrite({
        actorAccountId: "a2",
        ownerAccountId: "a1",
        role: "member",
      }),
    ).toBe(true);
    expect(
      authorizeDesignWrite({
        actorAccountId: "a2",
        ownerAccountId: "a1",
        role: "viewer",
      }),
    ).toBe(false);
    expect(
      authorizeDesignWrite({
        actorAccountId: "a2",
        ownerAccountId: "a1",
        role: null,
      }),
    ).toBe(false);
    expect(
      authorizeDesignWrite({
        actorAccountId: "",
        ownerAccountId: "a1",
        role: "owner",
      }),
    ).toBe(false);
  });

  it("audit carries hashes and ids only — never names, text or photos", () => {
    const { doc } = weddingDoc();
    const r1 = genesisDesignRevision(doc, meta("k1"));
    if (!r1.ok) throw new Error("genesis");
    const audit = designAuditEvent(r1.revision);
    const flat = JSON.stringify(audit);
    expect(flat).not.toContain("Layla");
    expect(flat).not.toContain("Palm Court");
    expect(audit.hash).toBe(r1.revision.hash);
    expect(audit.actorAccountId).toBe("acct-owner");
  });
});
