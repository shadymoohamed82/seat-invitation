/**
 * ATLAS W2-10 — deputy/demo AI-icon honesty + permission/refusal
 * matrices.
 *
 * The icon must never promise a capability the server will refuse:
 * - deputy: no AI in v1 (D-AI7) — panel-context says invisible with
 *   every capability false, and every AI route refuses the deputy
 *   secret server-side, not just in the UI.
 * - demo: writing on, organizer query + creation off (D-AI6/D-EC6)
 *   — panel-context carries that capability set explicitly, sends
 *   no awaiting/days-to-go suggestion counts, and the panel copy
 *   (tooltip, title, input) says writing, never "ask about".
 * - host/account: capabilities match what the server allows.
 * - door/guest pages never register the assistant, and the shell
 *   renders icon AND panel only for a registration whose scope the
 *   server context matches (an open panel must not survive
 *   navigation to the door or to a deputy event).
 *
 * Deputy refusal matrix (server-side, deputy secret as credential):
 * delete, secret regeneration, audit, door PIN, deputy naming/
 * revoking, recovery, claim (the entitlement-adjacent ownership
 * door — no entitlement/pass route exists in this tree yet; the
 * access slice owns it), and AI write/chat/create/panel-context.
 * Demo boundaries: claim, template-from-demo, AI create refused;
 * writing allowed, query refused (chat refusal itself is pinned in
 * shell-scope T-SH.12). Demo explore powers that are decided
 * (dashboard/guests/settings open, DF-87 door PIN deferred) are
 * deliberately NOT asserted away here.
 */
import { describe, expect, it, beforeAll } from "vitest";
import fs from "node:fs";
import { useTempDb } from "../setup";
import { GET as getPanelContext } from "@/app/api/ai/panel-context/route";
import { POST as postAiChat } from "@/app/api/ai/chat/route";
import { POST as postAiCreate } from "@/app/api/ai/create/route";
import { DELETE as deleteEvent, PATCH as patchEvent } from "@/app/api/events/[id]/route";
import { GET as getDeputy, POST as postDeputy, DELETE as deleteDeputy } from "@/app/api/events/[id]/deputy/route";
import { GET as getAudit } from "@/app/api/events/[id]/audit/route";
import { PUT as putHostSecret } from "@/app/api/events/[id]/host-secret/route";
import { POST as postRecover } from "@/app/api/events/[id]/recover/route";
import { POST as postClaim } from "@/app/api/events/[id]/claim/route";
import { POST as postTemplate } from "@/app/api/templates/route";
import { demoSeeded, req, seedChat, DEMO_EVENT_ID, type ChatSeed } from "./chat-helpers";

await useTempDb();

let seed: ChatSeed;
beforeAll(async () => {
  seed = await seedChat();
  await demoSeeded();
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const NO_CAPS = { writing: false, query: false, create: false, producer: false, design: false };

async function panelContext(opts: {
  eventId?: string;
  hostSecret?: string | null;
  session?: ChatSeed["a"]["session"] | null;
}) {
  const url = opts.eventId
    ? `http://localhost/api/ai/panel-context?eventId=${opts.eventId}`
    : "http://localhost/api/ai/panel-context";
  const res = await getPanelContext(
    req("GET", url, { hostSecret: opts.hostSecret ?? null, session: opts.session ?? null }),
  );
  expect(res.status).toBe(200);
  return res.json();
}

describe("W2-10 panel-context capability honesty", () => {
  it("deputy: invisible, every capability false, no event facts leaked", async () => {
    const ctx = await panelContext({ eventId: seed.evA.id, hostSecret: seed.deputySecret });
    expect(ctx.visible).toBe(false);
    expect(ctx.capabilities).toEqual(NO_CAPS);
    expect(ctx.eventName).toBeUndefined();
    expect(ctx.awaiting).toBeUndefined();
  });

  it("anonymous and other-account callers: invisible, no capabilities", async () => {
    const anon = await panelContext({ eventId: seed.evA.id });
    expect(anon.visible).toBe(false);
    expect(anon.capabilities).toEqual(NO_CAPS);
    const other = await panelContext({ eventId: seed.evA.id, session: seed.b.session });
    expect(other.visible).toBe(false);
    expect(other.capabilities).toEqual(NO_CAPS);
    const anonAccount = await panelContext({});
    expect(anonAccount.visible).toBe(false);
    expect(anonAccount.capabilities).toEqual(NO_CAPS);
  });

  it("host secret + owning account: writing + producer + query on (Stage 3 built)", async () => {
    for (const creds of [
      { hostSecret: seed.evA.secret },
      { session: seed.a.session },
    ]) {
      const ctx = await panelContext({ eventId: seed.evA.id, ...creds });
      expect(ctx.visible).toBe(true);
      expect(ctx.eventId).toBe(seed.evA.id);
      expect(ctx.capabilities.writing).toBe(true);
      expect(ctx.capabilities.query).toBe(true);
      expect(ctx.capabilities.producer).toBe(true);
      expect(ctx.isDemo).toBe(false);
    }
  });

  it("signed-in account scope: visible with creation on", async () => {
    const ctx = await panelContext({ session: seed.a.session });
    expect(ctx.visible).toBe(true);
    expect(ctx.scopeKind).toBe("account");
    expect(ctx.capabilities).toEqual({ writing: true, query: true, create: true, producer: false, design: true });
  });

  it("demo: writing only — query and create off, no suggestion counts sent", async () => {
    const ctx = await panelContext({ eventId: DEMO_EVENT_ID });
    expect(ctx.visible).toBe(true);
    expect(ctx.isDemo).toBe(true);
    expect(ctx.eventId).toBe(DEMO_EVENT_ID);
    expect(ctx.capabilities).toEqual({ writing: true, query: false, create: false, producer: false, design: false });
    // The suggestion dot/line is a counts surface; query is off on
    // the demo, so the server must not feed it sample counts.
    expect(ctx.awaiting).toBeUndefined();
    expect(ctx.daysToGo).toBeUndefined();
  });
});

describe("W2-10 deputy refusal matrix (server-side)", () => {
  const deputyReq = (method: string, url: string, body?: unknown) =>
    req(method, url, { hostSecret: seed.deputySecret, body });

  it("delete / secret regeneration / audit / deputy naming+revoking all 403", async () => {
    const id = seed.evA.id;
    expect((await deleteEvent(deputyReq("DELETE", `http://localhost/api/events/${id}`), params(id))).status).toBe(403);
    expect((await putHostSecret(deputyReq("PUT", `http://localhost/api/events/${id}/host-secret`, {}), params(id))).status).toBe(403);
    expect((await getAudit(deputyReq("GET", `http://localhost/api/events/${id}/audit`), params(id))).status).toBe(403);
    expect((await getDeputy(deputyReq("GET", `http://localhost/api/events/${id}/deputy`), params(id))).status).toBe(403);
    expect((await postDeputy(deputyReq("POST", `http://localhost/api/events/${id}/deputy`, { name: "Second" }), params(id))).status).toBe(403);
    expect((await deleteDeputy(deputyReq("DELETE", `http://localhost/api/events/${id}/deputy`), params(id))).status).toBe(403);
  });

  it("door PIN change 403 (deputy may change other settings, never the PIN)", async () => {
    const id = seed.evA.id;
    const res = await patchEvent(
      deputyReq("PATCH", `http://localhost/api/events/${id}`, { doorPin: "9876" }),
      params(id),
    );
    expect(res.status).toBe(403);
  });

  it("recovery: the deputy secret is not a recovery code and the host link survives", async () => {
    const id = seed.evA.id;
    const res = await postRecover(
      req("POST", `http://localhost/api/events/${id}/recover`, {
        body: { recoveryCode: seed.deputySecret },
      }),
      params(id),
    );
    // Refused (the deputy secret is not even recovery-code shaped,
    // so validation may answer 400 before the 403 match check) and
    // no fresh host secret is issued either way.
    expect([400, 403]).toContain(res.status);
    expect((await res.json()).hostSecret).toBeUndefined();
    const ctx = await panelContext({ eventId: id, hostSecret: seed.evA.secret });
    expect(ctx.visible).toBe(true);
  });

  it("claim: the deputy secret proves nothing — ownership cannot move", async () => {
    const res = await postClaim(
      req("POST", `http://localhost/api/events/${seed.unclaimed.id}/claim`, {
        session: seed.b.session,
        body: { secret: seed.deputySecret },
      }),
      params(seed.unclaimed.id),
    );
    expect(res.status).toBe(403);
  });

  it("AI: chat 403, create 401 — no model spend for a deputy", async () => {
    const chat = await postAiChat(
      deputyReq("POST", "http://localhost/api/ai/chat", {
        eventId: seed.evA.id,
        capability: "writing",
        message: "Write an invitation",
        pageKind: "dashboard",
        language: "en",
      }),
    );
    expect(chat.status).toBe(403);
    const create = await postAiCreate(deputyReq("POST", "http://localhost/api/ai/create", {}));
    expect(create.status).toBe(401);
  });
});

describe("W2-10 demo boundaries", () => {
  it("claim and template-from-demo refused; AI create needs an account", async () => {
    const claim = await postClaim(
      req("POST", `http://localhost/api/events/${DEMO_EVENT_ID}/claim`, {
        session: seed.a.session,
        body: { secret: "anything" },
      }),
      params(DEMO_EVENT_ID),
    );
    expect(claim.status).toBe(403);
    const template = await postTemplate(
      req("POST", "http://localhost/api/templates", {
        body: { eventId: DEMO_EVENT_ID, name: "Demo copy" },
      }),
    );
    expect(template.status).toBe(400);
    const create = await postAiCreate(req("POST", "http://localhost/api/ai/create", { body: {} }));
    expect(create.status).toBe(401);
  });
});

describe("W2-10 icon/panel visibility matches server capability (source pins)", () => {
  const read = (p: string) => fs.readFileSync(p, "utf8");

  it("shell renders icon AND panel only when registration scope matches the server context", () => {
    const shell = read("src/features/ai-assistant/index.tsx");
    expect(shell).toContain("contextMatches");
    expect(shell).toContain("panelContext.eventId === registration.eventId");
    // The panel is gated by the same match, not by `open` alone —
    // an open panel must not survive to the door/deputy surface.
    expect(shell).toMatch(/contextMatches && ai\.open/);
    expect(shell).toContain("aiPanelIconTipDemo");
  });

  it("panel demo copy says writing, never ask-about; create chips follow capability", () => {
    const panel = read("src/features/ai-assistant/panel.tsx");
    expect(panel).toContain("aiPanelPanelTitleDemo");
    expect(panel).toContain("aiPanelInputDemo");
    expect(panel).toContain("capabilities");
  });

  it("door, check-in and guest pages never register the assistant", () => {
    for (const dir of ["src/app/door", "src/app/checkin", "src/app/invite"]) {
      const files = fs.readdirSync(dir, { recursive: true }) as string[];
      for (const f of files) {
        if (!/\.(tsx|ts)$/.test(f)) continue;
        expect(read(`${dir}/${f}`), `${dir}/${f}`).not.toContain("AiAssistantRegistration");
      }
    }
  });

  it("demo copy exists in both dictionaries and promises writing only", () => {
    const en = read("src/lib/i18n/en.ts");
    const ar = read("src/lib/i18n/ar.ts");
    for (const key of ["aiPanelIconTipDemo", "aiPanelPanelTitleDemo", "aiPanelInputDemo"]) {
      expect(en).toContain(key);
      expect(ar).toContain(key);
    }
    expect(en).not.toMatch(/aiPanel(IconTip|PanelTitle|Input)Demo: "[^"]*[Aa]sk about/);
  });
});
