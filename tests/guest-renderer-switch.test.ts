/**
 * S3 step 4 — guest renderer switch (docs/invitation-design.md).
 * Checks defined before code (screens imagined first):
 * - Wedding sealed/open, occasion closed/open, film envelope/phases
 *   wear the design identity the host confirmed: theme tokens,
 *   nameStyle, seal shape. Ritual object per occasion preserved;
 *   formal wedding restraint (no mascot, no price/lock/internal copy).
 * - Merge law: the live film row is guest content + switches
 *   (editor autosave, enabled, showInCeremony privacy take effect
 *   immediately); the head revision supplies pattern identity while
 *   the film design is still the one that direction left, and its
 *   film when no live film row exists. No revision / migration 048
 *   absent / unreadable head = today's film exactly (fallback).
 * - No ghost sections: a design-only feed carries the look and no
 *   invented sections; showInCeremony=false hides feed AND design.
 * - Ask + general reply gate read the same effective guest film;
 *   their existing laws are unchanged. Named + one-link preserved
 *   (same GET serves both); another event's design never leaks.
 * Waheed: emotion first (names in the chosen setting), measured
 * 60-30-10 from pattern tokens, one distinct element (seal/names),
 * one next step (tap, then reply), choice diet, calm real imagery.
 */
import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { createEvent } from "@/features/events";
import { appendEventDesignRevision } from "@/features/invitation-design";
import { saveWeddingFilm } from "@/features/wedding-film";
import {
  applyDesignDirection,
  designDirectionConfirmHash,
  docFromStudioDraft,
  genesisDesignRevision,
  guestInvitationSource,
  type InvitationDesignDoc,
} from "@/lib/invitation-design";
import { DESIGN_PATTERNS, proposalForPattern } from "@/lib/agent-design";
import { catalogueGuestDesign } from "@/lib/shared/guest-design";
import { guestDesignForEditor } from "@/lib/shared/design-studio";
import { saveGuests } from "@/features/guests";
import { POST as askPost } from "@/app/api/invite/[token]/ask/route";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";
import { emptyWeddingFilm, type WeddingFilm } from "@/lib/shared/wedding-film";
import { GET as filmGet } from "@/app/api/events/[id]/wedding-film/route";
import { POST as generalPost } from "@/app/api/invite/general/[eventId]/route";
import { useTempDb } from "./setup";

beforeEach(async () => { await useTempDb(); });

const NOW = Date.parse("2026-12-17T20:00:00.000Z");
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

function weddingDoc(over: Partial<WeddingFilm> = {}): InvitationDesignDoc {
  const draft = {
    ...defaultStudioDraft("wedding", NOW),
    name: "Layla & Omar",
    date: "2027-06-12T19:00",
    place: "The Palm Court, Cairo",
    inviteText: "We cannot wait to celebrate with you.",
    program: [{ time: "19:00", label: "Welcome" }],
  };
  const doc = docFromStudioDraft(draft);
  return { ...doc, film: { ...doc.film, ...over } };
}

/** A head doc carrying the midnight-foil pattern (agent-only). */
function patternedDoc(over: Partial<WeddingFilm> = {}): InvitationDesignDoc {
  const genesis = genesisDesignRevision(weddingDoc(), {
    actorAccountId: "acct-owner", idempotencyKey: "genesis", createdAt: new Date(NOW).toISOString(),
  });
  if (!genesis.ok) throw new Error(genesis.reason);
  const proposal = proposalForPattern("midnight-foil", genesis.revision.doc.film.designId);
  if (!proposal) throw new Error("pattern missing");
  const applied = applyDesignDirection(genesis.revision, proposal, {
    actorAccountId: "acct-owner", idempotencyKey: "apply",
    createdAt: new Date(NOW).toISOString(),
    confirmHash: designDirectionConfirmHash(genesis.revision, proposal),
  });
  if (!applied.ok) throw new Error(applied.reason);
  const doc = applied.revision.doc;
  return { ...doc, film: { ...doc.film, ...over } };
}

describe("pure resolver: guestInvitationSource merge law", () => {
  it("pattern identity reaches guests; live film content + switches win", () => {
    const head = patternedDoc({ dressEn: "old words", enabled: false });
    const live: WeddingFilm = {
      ...head.film, dressEn: "new words", enabled: true, showInCeremony: true,
    };
    const source = guestInvitationSource(head, live);
    expect(source.film?.dressEn).toBe("new words");
    expect(source.film?.enabled).toBe(true);
    expect(source.design?.theme.bg).toBe("#171310");
    expect(source.design?.shape.nameStyle).toBe("modern");
    expect(source.design?.shape.seal).toBe("square");
    expect(source.design?.shape.groundTone).toBe("dark");
  });

  it("hand-picking a different catalogue design drops the pattern", () => {
    const head = patternedDoc();
    const live: WeddingFilm = { ...head.film, designId: "garden-dusk" };
    const source = guestInvitationSource(head, live);
    // Invite35: garden-dusk opens the Kosha night world.
    expect(source.design?.theme.bg).toBe("#0D2A20");
    expect(source.design?.shape.nameStyle).toBe("serif");
    expect(source.design?.shape.motif).toBe("botanical");
  });

  it("no head: catalogue identity from the film; no designId = house look", () => {
    const catalogue = guestInvitationSource(null, {
      ...emptyWeddingFilm(), designId: "quiet-line",
    });
    expect(catalogue.design?.shape.seal).toBe("square");
    expect(catalogue.design?.shape.nameStyle).toBe("modern");
    const house = guestInvitationSource(null, emptyWeddingFilm());
    expect(house.design).toBeNull();
    expect(house.film).not.toBeNull();
  });

  it("head film stands when no live film row exists; null/null is today", () => {
    const head = patternedDoc({ dressEn: "from the version" });
    const source = guestInvitationSource(head, null);
    expect(source.film?.dressEn).toBe("from the version");
    expect(source.design?.theme.bg).toBe("#171310");
    expect(guestInvitationSource(null, null)).toEqual({ film: null, design: null });
  });

  it("deterministic: same inputs, same source, inputs unmutated", () => {
    const head = patternedDoc();
    const live = { ...head.film };
    const a = guestInvitationSource(head, live);
    const b = guestInvitationSource(head, live);
    expect(a).toEqual(b);
    expect(live.designId).toBe(head.film.designId);
  });
});

describe("ceremony feed carries the design, nothing internal", () => {
  it("design-only feed exists with no ghost content", () => {
    const source = guestInvitationSource(patternedDoc(), {
      ...emptyWeddingFilm(), designId: patternedDoc().film.designId,
    });
    const feed = ceremonyFeedFromFilm(source.film, "wedding", source.design);
    expect(feed).not.toBeNull();
    expect(feed?.design?.theme.bg).toBe("#171310");
    expect(feed?.photos).toEqual([]);
    expect(feed?.programme).toEqual([]);
    expect(feed?.storyEn).toBe("");
  });

  it("showInCeremony=false hides the design with the feed", () => {
    const head = patternedDoc();
    const source = guestInvitationSource(head, { ...head.film, showInCeremony: false });
    expect(ceremonyFeedFromFilm(source.film, "wedding", source.design)).toBeNull();
  });

  it("wire carries no pattern id, price, lock or phase internals (gifts chapter rides)", () => {
    const head = patternedDoc({ giftsEn: "secret gift words" });
    const source = guestInvitationSource(head, { ...head.film, storyEn: "Ours." });
    const feed = ceremonyFeedFromFilm(source.film, "wedding", source.design);
    const wire = JSON.stringify(feed);
    expect(wire).not.toContain("midnight-foil");
    // Invite35: gifts chapter words are guest content, exact.
    expect(feed?.giftsEn).toBe("secret gift words");
    for (const key of ["patternId", "price", "lock", "phaseMode", "enabled"]) {
      expect(feed).not.toHaveProperty(key);
    }
  });

  it("localized + occasion rich pass the design through untouched", () => {
    const head = patternedDoc();
    const source = guestInvitationSource(head, { ...head.film, storyEn: "Ours." });
    const feed = ceremonyFeedFromFilm(source.film, "engagement", source.design)!;
    const rich = localizeCeremonyFeed(feed, "ar");
    expect(rich.design?.theme.bg).toBe("#171310");
    expect(occasionRichFromFeed(rich).design?.shape.seal).toBe("square");
  });
});

async function ownedWedding() {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  const event = await createEvent({
    name: "Layla & Omar", date: "2027-06-12T19:00:00.000Z", venueId: null,
    linkMode: "general", generalOpen: true, eventType: "wedding",
  } as never);
  const db = await getDb();
  await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`).run(account.id, event.id);
  return { account, event };
}

async function appendDoc(eventId: string, actor: string, owner: string, key: string, doc: InvitationDesignDoc) {
  const result = await appendEventDesignRevision({
    eventId, actorAccountId: actor, ownerAccountId: owner, role: null,
    idempotencyKey: key, write: { kind: "human", doc },
  });
  if (!result.ok) throw new Error(result.reason);
  return result.revision;
}

const getFilm = async (eventId: string) => {
  const res = await filmGet(
    new NextRequest(`http://localhost/api/events/${eventId}/wedding-film`),
    { params: Promise.resolve({ id: eventId }) },
  );
  return { status: res.status, body: await res.json() };
};

describe("GET wedding-film: the switch at the guest boundary", () => {
  it("confirmed pattern reaches the guest ceremony (film off)", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc();
    await saveWeddingFilm(event.id, { ...head.film, storyEn: "Ours." });
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const { status, body } = await getFilm(event.id);
    expect(status).toBe(200);
    expect(body.film).toBeNull();
    expect(body.ceremony.design.theme.bg).toBe("#171310");
    expect(body.ceremony.design.shape.nameStyle).toBe("modern");
    expect(body.design.theme.bg).toBe("#171310");
  });

  it("no revision: film fallback exactly as today, catalogue identity only", async () => {
    const { event } = await ownedWedding();
    await saveWeddingFilm(event.id, {
      ...emptyWeddingFilm(), designId: "garden-dusk", storyEn: "Ours.",
    });
    const { body } = await getFilm(event.id);
    expect(body.ceremony.design.theme.bg).toBe("#0D2A20"); // Kosha night (Invite35)
    expect(body.ceremony.storyEn).toBe("Ours.");
  });

  it("migration 048 absent: guest read falls back to the film, never breaks", async () => {
    const { event } = await ownedWedding();
    await saveWeddingFilm(event.id, { ...emptyWeddingFilm(), storyEn: "Ours." });
    const db = await getDb();
    await db.prepare(`DROP TABLE event_design_revisions`).run();
    const { status, body } = await getFilm(event.id);
    expect(status).toBe(200);
    expect(body.ceremony.storyEn).toBe("Ours.");
    expect(body.design).toBeNull();
  });

  it("private draft (showInCeremony=false, film off) hides design from guests", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc();
    await saveWeddingFilm(event.id, { ...head.film, storyEn: "Ours.", showInCeremony: false });
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const { body } = await getFilm(event.id);
    expect(body.ceremony).toBeNull();
    expect(body.design).toBeNull();
    expect(JSON.stringify(body)).not.toContain("#171310");
  });

  it("film phases keep their law: save-the-date carries design, no programme", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc({ enabled: true, phaseMode: "save-the-date" });
    await saveWeddingFilm(event.id, head.film);
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const { body } = await getFilm(event.id);
    expect(body.phase).toBe("save-the-date");
    expect(body.ceremony).toBeNull();
    expect(body.design.theme.bg).toBe("#171310");
  });

  it("another event's design never leaks into this guest read", async () => {
    const a = await ownedWedding();
    const b = await ownedWedding();
    const head = patternedDoc();
    await saveWeddingFilm(a.event.id, { ...head.film, storyEn: "A." });
    await appendDoc(a.event.id, a.account.id, a.account.id, "v1", head);
    await saveWeddingFilm(b.event.id, { ...emptyWeddingFilm(), storyEn: "B." });
    const { body } = await getFilm(b.event.id);
    expect(body.design).toBeNull();
    expect(body.ceremony.storyEn).toBe("B.");
  });

  it("head film serves guests when the film row is gone", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc({ storyEn: "From the version." });
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const { body } = await getFilm(event.id);
    expect(body.ceremony.storyEn).toBe("From the version.");
    expect(body.ceremony.design.theme.bg).toBe("#171310");
  });
});

describe("general reply gate reads the effective film", () => {
  it("save-the-date in the head film (no live row) still holds replies", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc({ enabled: true, phaseMode: "save-the-date" });
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const res = await generalPost(
      new NextRequest(`http://localhost/api/invite/general/${event.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Walk In" }),
      }),
      { params: Promise.resolve({ eventId: event.id }) },
    );
    expect(res.status).toBe(409);
  });
});

describe("consumption: ceremonies + film wear the design", () => {
  it("WeddingCeremony + OccasionCeremony + film section consume theme/nameStyle/seal", () => {
    const wedding = read("src/components/invite/WeddingCeremony.tsx");
    expect(wedding).toContain("rich?.design");
    expect(wedding).toContain("guestDesignNameFontClass");
    const occasion = read("src/components/invite/OccasionCeremony.tsx");
    expect(occasion).toContain("rich?.design");
    const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(film).toContain("design");
    expect(film).toContain("guestDesignThemeFor");
  });

  it("both guest surfaces pass the feed design into rich props", () => {
    for (const file of [
      "src/components/invite/InviteScreen.tsx",
      "src/components/GeneralLinkForm.tsx",
    ]) {
      expect(read(file)).toContain("localizeCeremonyFeed");
    }
    const feed = read("src/lib/shared/ceremony-feed.ts");
    expect(feed).toContain("design");
  });

  it("formal guest face: no mascot in ceremony/film components", () => {
    for (const file of [
      "src/components/invite/WeddingCeremony.tsx",
      "src/components/invite/OccasionCeremony.tsx",
      "src/components/wedding-film/WeddingFilmSection.tsx",
    ]) {
      expect(read(file).toLowerCase()).not.toContain("mascot");
      expect(read(file).toLowerCase()).not.toContain("teddy");
    }
  });
});

describe("catalogue shape pin + editor preview parity", () => {
  it("catalogueGuestDesign mirrors the catalogue patterns exactly", () => {
    for (const pattern of DESIGN_PATTERNS) {
      if (!pattern.catalogueId) continue;
      const design = catalogueGuestDesign(pattern.catalogueId);
      expect(design?.theme).toEqual(pattern.theme);
      expect(design?.shape).toEqual({
        ritual: pattern.ritual, layout: pattern.layout,
        motif: pattern.motif, nameStyle: pattern.nameStyle,
        seal: pattern.seal, groundTone: pattern.groundTone,
      });
    }
  });

  it("editor preview identity equals the guest identity", () => {
    const head = patternedDoc();
    const live = { ...head.film, storyEn: "edited" };
    expect(guestDesignForEditor(head, live))
      .toEqual(guestInvitationSource(head, live).design);
    const dropped = { ...live, designId: "garden-dusk" as const };
    expect(guestDesignForEditor(head, dropped))
      .toEqual(guestInvitationSource(head, dropped).design);
    expect(guestDesignForEditor(null, emptyWeddingFilm())).toBeNull();
  });
});

describe("ask reads the effective film", () => {
  it("dress answer comes from the head film when no live row exists", async () => {
    const { account, event } = await ownedWedding();
    const head = patternedDoc({ enabled: true, dressEn: "Evening formal, please." });
    await appendDoc(event.id, account.id, account.id, "v1", head);
    const [guest] = await saveGuests(event.id, [{ name: "Sara Guest", partySize: 1 }] as never);
    const res = await askPost(
      new NextRequest(`http://localhost/api/invite/${guest.token}/ask`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chip: "dress", language: "en" }),
      }),
      { params: Promise.resolve({ token: guest.token! }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).toContain("Evening formal");
  });
});
