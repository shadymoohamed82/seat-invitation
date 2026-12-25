/**
 * S4 teddy NL taste (checks first, ~/tmp-verify/s4-teddy-taste/CHECKS.md):
 * - Teddy panel in editor (settings, event-bound) and Studio
 *   (signed-in draft) offers design as a real operation, gated by
 *   a server capability: host + launch-4, never demo/deputy/anon,
 *   never guest/door (no registration there, existing law).
 * - Deterministic only: the budget cap is an activation check, not
 *   spend-enforced, and no model call is wired (agent-model-costs),
 *   so taste text goes to the deterministic parser, is never
 *   stored, and no prompt ever exists to leak guest data into.
 * - Editor: describe -> exactly 3 distinct directions with names ->
 *   pick -> hash-bound confirm appends a revision guests then open.
 * - Studio: describe -> 3 on-device directions -> confirm carries
 *   patternId in the local draft; publish genesis doc carries the
 *   exact allowlisted pattern identity; hand-picking a catalogue
 *   design clears the pattern. Taste text never enters the draft.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { createEvent } from "@/features/events";
import { appendEventDesignRevision } from "@/features/invitation-design";
import { docFromStudioDraft } from "@/lib/invitation-design";
import {
  defaultStudioDraft, parseStudioDraft, serializeStudioDraft,
} from "@/lib/shared/studio-draft";
import {
  guestDesignForPattern, studioGenesisDoc,
} from "@/lib/shared/design-studio";
import { DESIGN_PATTERNS } from "@/lib/agent-design";
import { aiPanelChipKeys } from "@/lib/shared/ai-journey";
import { GET as panelContext } from "@/app/api/ai/panel-context/route";
import { POST as directionsPost } from "@/app/api/events/[id]/design/directions/route";
import { POST as designPost } from "@/app/api/events/[id]/design/route";
import { GET as filmGet } from "@/app/api/events/[id]/wedding-film/route";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { useTempDb } from "./setup";

beforeEach(async () => { await useTempDb(); });

const NOW = Date.parse("2026-12-18T00:00:00.000Z");
const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

async function ownedEvent(eventType = "wedding") {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, "correct-horse-battery",
  );
  const event = await createEvent({
    name: "Layla & Omar", date: "2027-06-12T19:00:00.000Z",
    venueId: null, linkMode: "general", generalOpen: true, eventType,
  } as never);
  const db = await getDb();
  await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(account.id, event.id);
  const { token, csrfToken } = await createSession(account.id, "test");
  return {
    account, event,
    auth: { cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken },
  };
}

function req(url: string, body: unknown, auth?: { cookie: string; csrf: string }) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    headers.Cookie = auth.cookie;
    headers["x-csrf-token"] = auth.csrf;
  }
  return new NextRequest(url, { method: "POST", headers, body: JSON.stringify(body) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const ALL = { writing: true, query: true, create: true, producer: true, design: true };

describe("teddy design chip (choice diet, capability-gated)", () => {
  it("settings leads with design when the server allows it, five chips", () => {
    const chips = aiPanelChipKeys({ pageKind: "settings", capabilities: ALL });
    expect(chips[0]).toBe("aiPanelChipDesignLook");
    expect(chips).toHaveLength(5);
    expect(chips).toContain("aiPanelChipSettingsInvitation");
  });
  it("no design chip without capability or on the demo", () => {
    expect(aiPanelChipKeys({
      pageKind: "settings", capabilities: { ...ALL, design: false },
    })).not.toContain("aiPanelChipDesignLook");
    expect(aiPanelChipKeys({
      pageKind: "settings", isDemo: true,
      capabilities: { writing: true, query: false, create: false, producer: false, design: false },
    })).not.toContain("aiPanelChipDesignLook");
    // Unknown capabilities never promise design (icon honesty).
    expect(aiPanelChipKeys({ pageKind: "settings" }))
      .not.toContain("aiPanelChipDesignLook");
  });
  it("studio leads with design; events/new does not promise it", () => {
    expect(aiPanelChipKeys({ pageKind: "studio", capabilities: ALL })[0])
      .toBe("aiPanelChipDesignLook");
    expect(aiPanelChipKeys({ pageKind: "new", capabilities: ALL }))
      .not.toContain("aiPanelChipDesignLook");
  });
  it("chip copy exists in both dictionaries, language-pure, teddy nameless", () => {
    for (const key of ["aiPanelChipDesignLook", "aiDesignTastePrompt",
      "aiDesignStudioConfirmWhat", "aiDesignNoHead", "aiDesignApplied",
      "aiDesignStudioApplied"] as const) {
      expect((en as Record<string, string>)[key], key).toBeTruthy();
      expect((ar as Record<string, string>)[key], key).toBeTruthy();
      expect((en as Record<string, string>)[key]).not.toMatch(/[؀-ۿ]/);
      expect((ar as Record<string, string>)[key]).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe("panel-context design capability", () => {
  it("host launch-4 event: design true; legacy occasion: false", async () => {
    const wedding = await ownedEvent("wedding");
    const res = await panelContext(new NextRequest(
      `http://localhost/api/ai/panel-context?eventId=${wedding.event.id}`,
      { headers: { Cookie: wedding.auth.cookie } },
    ));
    const body = await res.json();
    expect(body.visible).toBe(true);
    expect(body.capabilities.design).toBe(true);

    const legacy = await ownedEvent("katb-kitab");
    const res2 = await panelContext(new NextRequest(
      `http://localhost/api/ai/panel-context?eventId=${legacy.event.id}`,
      { headers: { Cookie: legacy.auth.cookie } },
    ));
    expect((await res2.json()).capabilities.design).toBe(false);
  });
  it("account scope design true; anonymous invisible, design false", async () => {
    const { auth } = await ownedEvent();
    const res = await panelContext(new NextRequest(
      "http://localhost/api/ai/panel-context",
      { headers: { Cookie: auth.cookie } },
    ));
    expect((await res.json()).capabilities.design).toBe(true);
    const anon = await panelContext(new NextRequest(
      "http://localhost/api/ai/panel-context",
    ));
    const anonBody = await anon.json();
    expect(anonBody.visible).toBe(false);
    expect(anonBody.capabilities.design).toBe(false);
  });
});

describe("studio draft pattern (local only, taste text never stored)", () => {
  const draft = () => ({
    ...defaultStudioDraft("wedding", NOW),
    name: "Layla & Omar", date: "2027-06-12T19:00",
  });
  it("patternId round-trips; old drafts without it still parse", () => {
    const withPattern = { ...draft(), patternId: "midnight-foil" };
    const parsed = parseStudioDraft(serializeStudioDraft(withPattern), NOW);
    expect(parsed?.patternId).toBe("midnight-foil");
    const old = JSON.parse(serializeStudioDraft(draft()));
    delete old.patternId;
    expect(parseStudioDraft(JSON.stringify(old), NOW)?.patternId ?? null)
      .toBeNull();
  });
  it("an unknown pattern is dropped to null, never half-applied", () => {
    const raw = JSON.parse(serializeStudioDraft(draft()));
    raw.patternId = "not-a-pattern";
    expect(parseStudioDraft(JSON.stringify(raw), NOW)?.patternId ?? null)
      .toBeNull();
  });
  it("genesis doc carries exact pattern shape+theme, or honest nulls", () => {
    const doc = studioGenesisDoc({ ...draft(), patternId: "midnight-foil" });
    const pattern = DESIGN_PATTERNS.find((p) => p.id === "midnight-foil")!;
    expect(doc.patternId).toBe("midnight-foil");
    expect(doc.theme).toEqual(pattern.theme);
    expect(doc.shape).toMatchObject({
      ritual: pattern.ritual, layout: pattern.layout, motif: pattern.motif,
      nameStyle: pattern.nameStyle, seal: pattern.seal,
      groundTone: pattern.groundTone,
    });
    const plain = studioGenesisDoc(draft());
    expect(plain.patternId).toBeNull();
    expect(plain.shape).toBeNull();
    expect(plain.theme).toBeNull();
  });
  it("guestDesignForPattern matches the allowlist, null otherwise", () => {
    const design = guestDesignForPattern("rosewood-salon");
    const pattern = DESIGN_PATTERNS.find((p) => p.id === "rosewood-salon")!;
    expect(design?.theme).toEqual(pattern.theme);
    expect(design?.shape.nameStyle).toBe(pattern.nameStyle);
    expect(guestDesignForPattern("nope")).toBeNull();
    expect(guestDesignForPattern(null)).toBeNull();
  });
});

describe("editor teddy flow over the existing routes", () => {
  it("EN + AR luxury taste -> 3 distinct -> hash confirm -> guests open it", async () => {
    const { account, event, auth } = await ownedEvent();
    const genesis = await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id,
      ownerAccountId: account.id, role: null, idempotencyKey: "genesis",
      write: { kind: "human", doc: docFromStudioDraft({
        ...defaultStudioDraft("wedding", NOW),
        name: "Layla & Omar", date: "2027-06-12T19:00",
        place: "The Palm Court, Cairo",
      }) },
    });
    if (!genesis.ok) throw new Error(genesis.reason);
    for (const taste of [
      "luxury white and gold, formal",
      "فخم أبيض وذهبي ورسمي",
    ]) {
      const res = await directionsPost(
        req(`http://localhost/api/events/${event.id}/design/directions`,
          { taste }, auth),
        ctx(event.id),
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.directions).toHaveLength(3);
      const signatures = new Set(
        body.directions.map((d: { proposal: { shapeSignature: string } }) =>
          d.proposal.shapeSignature),
      );
      expect(signatures.size).toBe(3);
      // Taste text is never stored anywhere in the design history.
      const db = await getDb();
      const rows = await db.prepare(
        `SELECT doc_json FROM event_design_revisions WHERE event_id = ?`,
      ).all(event.id) as { doc_json: string }[];
      for (const row of rows) expect(row.doc_json).not.toContain(taste);
    }
    const res = await directionsPost(
      req(`http://localhost/api/events/${event.id}/design/directions`,
        { taste: "luxury white and gold, formal" }, auth),
      ctx(event.id),
    );
    const { directions } = await res.json();
    const pick = directions[0];
    // Wrong hash refused; exact hash appends the revision.
    const wrong = await designPost(
      req(`http://localhost/api/events/${event.id}/design`, {
        kind: "direction", idempotencyKey: randomUUID(),
        patternId: pick.proposal.patternId, confirmHash: "0".repeat(64),
      }, auth),
      ctx(event.id),
    );
    expect(wrong.ok).toBe(false);
    const applied = await designPost(
      req(`http://localhost/api/events/${event.id}/design`, {
        kind: "direction", idempotencyKey: randomUUID(),
        patternId: pick.proposal.patternId, confirmHash: pick.confirmHash,
      }, auth),
      ctx(event.id),
    );
    expect(applied.ok).toBe(true);
    expect((await applied.json()).revision.source).toBe("agent-direction");
    // Guests then open the confirmed look (S3 renderer switch).
    const film = await filmGet(
      new NextRequest(`http://localhost/api/events/${event.id}/wedding-film`),
      ctx(event.id),
    );
    const filmBody = await film.json();
    const guestDesign = filmBody.design ?? filmBody.ceremony?.design;
    expect(guestDesign?.theme).toEqual(pick.proposal.tokens.theme);
  });
  it("another account cannot ask or apply", async () => {
    const owner = await ownedEvent();
    const stranger = await ownedEvent();
    const genesis = await appendEventDesignRevision({
      eventId: owner.event.id, actorAccountId: owner.account.id,
      ownerAccountId: owner.account.id, role: null,
      idempotencyKey: "genesis",
      write: { kind: "human", doc: docFromStudioDraft({
        ...defaultStudioDraft("wedding", NOW),
        name: "Layla & Omar", date: "2027-06-12T19:00",
      }) },
    });
    if (!genesis.ok) throw new Error(genesis.reason);
    const res = await directionsPost(
      req(`http://localhost/api/events/${owner.event.id}/design/directions`,
        { taste: "luxury white and gold" }, stranger.auth),
      ctx(owner.event.id),
    );
    expect(res.ok).toBe(false);
  });
});

describe("consumption pins (teddy does it, not a chat facade)", () => {
  it("panel design chip opens taste mode without sending chat", () => {
    const panel = read("src/features/ai-assistant/panel.tsx");
    expect(panel).toContain("aiPanelChipDesignLook");
    expect(panel).toContain("DesignTaste");
  });
  it("taste leaf uses deterministic routes/parser, confirm before apply", () => {
    const leaf = read("src/features/ai-assistant/design-taste.tsx");
    expect(leaf).toContain("/design/directions");
    expect(leaf).toContain("confirmHash");
    expect(leaf).toContain("parseDesignTaste");
    expect(leaf).toContain("proposeDesigns");
    // No model call, no auto publish/send/delete in the leaf.
    expect(leaf).not.toMatch(/generateText|streamText|GEMINI|openai/i);
  });
  it("editor syncs after teddy applies; studio registers + carries pattern", () => {
    expect(read("src/lib/ai-panel-bridge.ts")).toContain("DesignApplied");
    expect(read("src/components/settings/DesignDirectionsPanel.tsx"))
      .toContain("subscribeAiDesignApplied");
    expect(read("src/app/studio/page.tsx")).toContain('pageKind="studio"');
    const studio = read("src/components/studio/StudioClient.tsx");
    // Genesis doc construction moved to the publish-save helper
    // (Inventory38 lane F); the Studio publish flow delegates to
    // it, so the pattern still rides into design version 1.
    expect(read("src/components/studio/studio-publish-flow.tsx"))
      .toContain("saveStudioFilmAndDesign");
    expect(read("src/components/studio/studio-publish-save.ts"))
      .toContain("studioGenesisDoc");
    expect(studio).toContain("registerAiDesignHandler");
    expect(read("src/components/studio/StudioPreview.tsx"))
      .toContain("guestDesignForPattern");
  });
  it("docs name deterministic-only + model activation conditions", () => {
    const doc = read("docs/invitation-design.md");
    expect(doc).toContain("S4");
    expect(doc).toMatch(/spend-enforced/);
  });
});
