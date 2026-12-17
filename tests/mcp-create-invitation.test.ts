/**
 * MCP create-invitation draft contract (create slice).
 *
 * Pins: the write tool is separate from the read manifest and its
 * safety proof, draft-only semantics (no publish/send/guest
 * surface), seat:create distinct from seat:read, persona-true
 * defaults, strict validation (credentials/tenant selectors
 * refused), idempotency replay/conflict, protocol refusal, and
 * no route imports the MCP surface.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  MCP_CREATE_INVITATION_TOOL,
  MCP_CREATE_SCOPE,
  MCP_OAUTH_EXPOSURE_ENABLED,
  MCP_READ_SCOPE,
  assertMcpManifestsSeparated,
  buildMcpManifest,
  buildMcpProtectedResourceMetadata,
  buildMcpWriteManifest,
  buildMcpWwwAuthenticateChallenge,
  createInMemoryDraftIdempotencyStore,
  handleMcpMessage,
  hasMcpScope,
  mapCreateInvitationToDraft,
  planCreateInvitationDraft,
  requiredScopeForMcpWriteTool,
  validateCreateInvitationArguments,
  validateMcpAccessTokenClaims,
} from "@/lib/mcp/index";
import type { JsonObject } from "@/lib/mcp/index";
import { createProposalSchema } from "@/lib/ai-create-schema";
import { EVENT_TYPE_PRESETS } from "@/lib/shared/new-event-presets";

const spec = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "docs/openapi.json"), "utf8"),
) as JsonObject;
const readManifest = buildMcpManifest(spec);
const NOW = new Date("2026-12-17T12:00:00");
const CONFIG = {
  resource: "https://seat-invitation.vercel.app/mcp",
  authorizationServers: ["https://auth.example.com"],
};

const WEDDING = {
  occasion: "wedding",
  hosts: ["Layla", "Omar"],
  date: "2028-03-20",
  venueText: "Grand Hall, Nasr City",
  idempotencyKey: "chatgpt-req-0001-abcd",
};

describe("write manifest separation", () => {
  it("create tool is absent from the read manifest; read proof intact", () => {
    expect(readManifest.tools).toHaveLength(9);
    expect(readManifest.tools.map((t) => t.name)).not.toContain(
      "create_invitation_draft",
    );
    for (const tool of readManifest.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
    expect(() =>
      assertMcpManifestsSeparated(readManifest, buildMcpWriteManifest()),
    ).not.toThrow();
  });

  it("mixing the write tool into the read manifest is refused", () => {
    const mixed = {
      ...readManifest,
      tools: [
        ...readManifest.tools,
        MCP_CREATE_INVITATION_TOOL as unknown as (typeof readManifest.tools)[number],
      ],
    };
    expect(() => assertMcpManifestsSeparated(mixed, buildMcpWriteManifest())).toThrow();
  });

  it("annotations are honest and scope is seat:create, not seat:read", () => {
    expect(MCP_CREATE_INVITATION_TOOL.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(requiredScopeForMcpWriteTool(MCP_CREATE_INVITATION_TOOL)).toBe(
      MCP_CREATE_SCOPE,
    );
    expect(MCP_CREATE_SCOPE).not.toBe(MCP_READ_SCOPE);
    expect(hasMcpScope("seat:read", MCP_CREATE_SCOPE)).toBe(false);
    expect(hasMcpScope("seat:create", MCP_CREATE_SCOPE)).toBe(true);
    expect(hasMcpScope("seat:create")).toBe(false);
  });

  it("description is curated: draft-only, no credential mechanics", () => {
    const d = MCP_CREATE_INVITATION_TOOL.description.toLowerCase();
    expect(d).toContain("draft");
    expect(d).toContain("never published");
    for (const word of ["token", "secret", "pin", "cookie", "password"]) {
      expect(d).not.toContain(word);
    }
  });

  it("no publish/send/guest/credential field exists in either schema", () => {
    const schemas = JSON.stringify([
      MCP_CREATE_INVITATION_TOOL.inputSchema,
      MCP_CREATE_INVITATION_TOOL.outputSchema,
    ]).toLowerCase();
    for (const word of [
      "publish", "send", "guestlist", "guests", "token", "secret",
      "pin", "accountid", "ownerid",
    ]) {
      expect(schemas).not.toContain(word);
    }
  });
});

describe("persona-true defaults", () => {
  it("wedding = one general link, confirmation only, nothing forced", () => {
    const check = validateCreateInvitationArguments(WEDDING, NOW);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const draft = mapCreateInvitationToDraft(check.value);
    expect(draft.status).toBe("draft");
    expect(draft.linkMode).toBe("general");
    expect(draft.doorMode).toBe("name-list");
    expect(draft.venueId).toBeNull();
    expect(draft.venueText).toBe("Grand Hall, Nasr City");
    expect(draft.modules).toEqual({ hall: false, seating: false, meals: false, qr: false });
    expect(draft.meals).toBe("none");
    expect(draft.seating).toBeNull();
    expect(draft.agentMayPublish).toBe(false);
    expect(draft.agentMaySend).toBe(false);
    expect(draft.name).toBe("Layla & Omar");
  });

  it("defaults mirror EVENT_TYPE_PRESETS for every occasion", () => {
    for (const [occasion, preset] of Object.entries(EVENT_TYPE_PRESETS)) {
      const check = validateCreateInvitationArguments(
        { occasion, title: "T", date: "2028-03-20", idempotencyKey: "key-000000000001" },
        NOW,
      );
      expect(check.ok, occasion).toBe(true);
      if (!check.ok) continue;
      const draft = mapCreateInvitationToDraft(check.value);
      if (preset.linkMode) expect(draft.linkMode, occasion).toBe(preset.linkMode);
      if (preset.doorMode) expect(draft.doorMode, occasion).toBe(preset.doorMode);
      if (preset.meals !== undefined) {
        expect(draft.modules.meals, occasion).toBe(preset.meals);
      }
      // No hallId was given, so no draft may claim a hall.
      expect(draft.venueId, occasion).toBeNull();
      expect(draft.modules.hall, occasion).toBe(false);
    }
  });

  it("opt-ins combine independently: hall view + QR, no seating/meals", () => {
    const check = validateCreateInvitationArguments(
      {
        ...WEDDING,
        hallId: "hall-1",
        modules: { hall: true, qr: true },
      },
      NOW,
    );
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const draft = mapCreateInvitationToDraft(check.value);
    expect(draft.modules).toEqual({ hall: true, seating: false, meals: false, qr: true });
    expect(draft.venueId).toBe("hall-1");
    expect(draft.seatingOff).toBe(true);
    expect(draft.doorMode).toBe("qr");
  });

  it("mapped draft fits the AI-creation proposal shape", () => {
    const check = validateCreateInvitationArguments(
      { ...WEDDING, hallId: "hall-1", modules: { hall: true, seating: true, meals: true } },
      NOW,
    );
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const draft = mapCreateInvitationToDraft(check.value);
    const { status, language, venueText, modules, assumptions, agentMayPublish, agentMaySend, ...proposal } = draft;
    void [status, language, venueText, modules, assumptions, agentMayPublish, agentMaySend];
    const parsed = createProposalSchema.safeParse({
      ...proposal,
      // The internal key is minted server-side by the executor;
      // a placeholder here only proves shape compatibility.
      idempotencyKey: "00000000-0000-4000-8000-000000000000",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("strict validation", () => {
  const bad: Array<[string, unknown]> = [
    ["credential arg", { ...WEDDING, token: "x" }],
    ["pin arg", { ...WEDDING, pin: "1234" }],
    ["account selector", { ...WEDDING, accountId: "acc-2" }],
    ["subject selector", { ...WEDDING, sub: "acc-2" }],
    ["publish flag", { ...WEDDING, publish: true }],
    ["guest list", { ...WEDDING, guests: [{ name: "X" }] }],
    ["unknown key", { ...WEDDING, theme: "gold" }],
    ["unknown module", { ...WEDDING, modules: { music: true } }],
    ["past date", { ...WEDDING, date: "2020-01-01" }],
    ["impossible date", { ...WEDDING, date: "2028-02-30" }],
    ["bad time", { ...WEDDING, time: "25:00" }],
    ["short idempotency key", { ...WEDDING, idempotencyKey: "abc" }],
    ["no title or hosts", { occasion: "wedding", date: "2028-03-20", idempotencyKey: "key-000000000001" }],
    ["seating without hallId", { ...WEDDING, modules: { seating: true } }],
    ["seating with hall off", { ...WEDDING, hallId: "h1", modules: { seating: true, hall: false } }],
    ["oversized title", { ...WEDDING, title: "x".repeat(121) }],
    ["guestCount out of range", { ...WEDDING, guestCount: 5000 }],
    ["bad occasion", { ...WEDDING, occasion: "party" }],
  ];
  for (const [label, args] of bad) {
    it(`refuses ${label}`, () => {
      expect(validateCreateInvitationArguments(args, NOW).ok).toBe(false);
    });
  }
});

describe("idempotency + tenant binding", () => {
  it("replay returns the same draft; different input conflicts", () => {
    const store = createInMemoryDraftIdempotencyStore();
    const first = planCreateInvitationDraft({ subject: "acc-1", arguments: WEDDING, store, now: NOW });
    const replay = planCreateInvitationDraft({ subject: "acc-1", arguments: WEDDING, store, now: NOW });
    expect(first.ok && replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(first.replayed).toBe(false);
      expect(replay.replayed).toBe(true);
      expect(replay.draft).toEqual(first.draft);
    }
    const conflict = planCreateInvitationDraft({
      subject: "acc-1",
      arguments: { ...WEDDING, date: "2028-04-01" },
      store,
      now: NOW,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.code).toBe("idempotency-conflict");
  });

  it("same key under another subject is a different tenant's draft", () => {
    const store = createInMemoryDraftIdempotencyStore();
    const a = planCreateInvitationDraft({ subject: "acc-1", arguments: WEDDING, store, now: NOW });
    const b = planCreateInvitationDraft({
      subject: "acc-2",
      arguments: { ...WEDDING, date: "2028-04-01" },
      store,
      now: NOW,
    });
    expect(a.ok && b.ok).toBe(true);
    if (b.ok) expect(b.replayed).toBe(false);
  });

  it("missing subject is refused before anything else", () => {
    const plan = planCreateInvitationDraft({
      subject: "",
      arguments: WEDDING,
      store: createInMemoryDraftIdempotencyStore(),
      now: NOW,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.code).toBe("subject-missing");
  });
});

describe("OAuth contract for seat:create", () => {
  it("metadata advertises seat:create only on explicit opt-in", () => {
    expect(buildMcpProtectedResourceMetadata(CONFIG).scopes_supported).toEqual([
      "seat:read",
    ]);
    expect(
      buildMcpProtectedResourceMetadata(CONFIG, { includeCreateScope: true })
        .scopes_supported,
    ).toEqual(["seat:read", "seat:create"]);
  });

  it("challenge can name seat:create; seat:write still refused", () => {
    expect(
      buildMcpWwwAuthenticateChallenge({ resource: CONFIG.resource, scope: MCP_CREATE_SCOPE }),
    ).toContain('scope="seat:create"');
    expect(() =>
      buildMcpWwwAuthenticateChallenge({
        resource: CONFIG.resource,
        scope: "seat:write" as never,
      }),
    ).toThrow();
  });

  it("a seat:read token cannot satisfy a seat:create call", () => {
    const nowSeconds = Math.floor(NOW.getTime() / 1000);
    const claims = {
      iss: "https://auth.example.com",
      aud: CONFIG.resource,
      exp: nowSeconds + 3600,
      sub: "acc-1",
      scope: "seat:read",
    };
    const refused = validateMcpAccessTokenClaims(claims, CONFIG, {
      nowSeconds,
      requiredScope: MCP_CREATE_SCOPE,
    });
    expect(refused.ok).toBe(false);
    expect(refused.reasons).toContain("scope-missing");
    const allowed = validateMcpAccessTokenClaims(
      { ...claims, scope: "seat:read seat:create" },
      CONFIG,
      { nowSeconds, requiredScope: MCP_CREATE_SCOPE },
    );
    expect(allowed.ok).toBe(true);
    expect(allowed.subject).toBe("acc-1");
  });
});

describe("protocol refusal + no exposure", () => {
  it("tools/list still advertises only the 9 read tools", () => {
    const response = handleMcpMessage(readManifest, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    })!;
    const tools = response.result?.tools as JsonObject[];
    expect(tools).toHaveLength(9);
    expect(tools.map((t) => t.name)).not.toContain("create_invitation_draft");
  });

  it("tools/call create_invitation_draft is refused, not executed", () => {
    const response = handleMcpMessage(readManifest, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "create_invitation_draft", arguments: WEDDING },
    })!;
    expect(response.result).toBeUndefined();
    expect(response.error?.data?.code).toBe("MCP_EXECUTION_NOT_ENABLED");
    expect(response.error?.data?.scope).toBe("seat:create");
    expect(response.error?.data?.draftOnly).toBe(true);
  });

  it("invalid create arguments reject before the refusal", () => {
    const response = handleMcpMessage(readManifest, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "create_invitation_draft",
        arguments: { ...WEDDING, accountId: "acc-2" },
      },
    })!;
    expect(response.error?.code).toBe(-32602);
  });

  it("exposure gate stays OFF and no app route imports the MCP surface", () => {
    expect(MCP_OAUTH_EXPOSURE_ENABLED).toBe(false);
    const appDir = path.join(process.cwd(), "src/app");
    const stack = [appDir];
    let checked = 0;
    while (stack.length > 0) {
      const dir = stack.pop() as string;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          checked += 1;
          expect(fs.readFileSync(full, "utf8"), full).not.toContain("@/lib/mcp");
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
