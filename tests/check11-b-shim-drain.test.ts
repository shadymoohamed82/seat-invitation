/**
 * Check11 slice B — ai scope-context drained from the two organizer
 * legacy shims (organizer-profiles, event-identity-overrides).
 *
 * buildWritingContext now takes the organizer identity resolvers as
 * injected values from app composition (writing-branch imports the
 * organizer feature index directly). These tests drive the public
 * ai surface with stub resolvers and pin: effective identity wins,
 * profile is the fallback, and a resolver failure is decoration
 * only (organizerName/accent null, context still built) — exactly
 * the pre-drain behaviour.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { buildWritingContext, type AiScope } from "@/features/ai";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";
import type { PublicOrganizerProfile } from "@/lib/shared/organizer-profile";

await useTempDb();

const scopeFor = (eventId: string): AiScope => ({
  kind: "event",
  eventId,
  accountId: null,
  via: "secret",
  scopeHash: "check11-b",
});

const identity = {
  displayName: "Meridian Labs",
  displayNameAr: null,
  organizationName: null,
  organizationNameAr: null,
  showLine: true,
  accent: "#123456",
  mark: "monogram",
  hasLogo: false,
  logo: null,
} as unknown as EffectiveOrganizerIdentity;

const profile = {
  displayName: "Profile Name",
  displayNameAr: null,
  organizationName: null,
  organizationNameAr: null,
  colours: null,
  logo: null,
  hasLogo: false,
  showOnInvitations: true,
} as unknown as PublicOrganizerProfile;

describe("check11-b: writing context identity injection", () => {
  it("effective identity wins; profile resolver is not consulted", async () => {
    const event = await makeEvent("Identity Wins Dinner");
    let profileCalls = 0;
    const ctx = await buildWritingContext(scopeFor(event.id), "en", {
      resolveEffectiveIdentityForEvent: async () => identity,
      resolveOrganizerProfileForEvent: async () => {
        profileCalls += 1;
        return profile;
      },
    });
    expect(ctx.organizerName).toBe("Meridian Labs");
    expect(ctx.accent).toBe("#123456");
    expect(profileCalls).toBe(0);
  });

  it("profile is the fallback when there is no effective identity", async () => {
    const event = await makeEvent("Profile Fallback Dinner");
    const ctx = await buildWritingContext(scopeFor(event.id), "en", {
      resolveEffectiveIdentityForEvent: async () => null,
      resolveOrganizerProfileForEvent: async () => profile,
    });
    expect(ctx.organizerName).toBe("Profile Name");
    expect(ctx.accent).toBeNull();
  });

  it("a resolver failure never blocks drafting", async () => {
    const event = await makeEvent("Resolver Failure Dinner");
    const ctx = await buildWritingContext(scopeFor(event.id), "en", {
      resolveEffectiveIdentityForEvent: async () => {
        throw new Error("resolver down");
      },
      resolveOrganizerProfileForEvent: async () => profile,
    });
    expect(ctx.organizerName).toBeNull();
    expect(ctx.accent).toBeNull();
    expect(ctx.eventName).toBe("Resolver Failure Dinner");
  });

  it("ai scope-context imports neither organizer shim", () => {
    const text = fs.readFileSync(
      path.join(process.cwd(), "src/features/ai/scope-context.ts"),
      "utf8",
    );
    expect(text).not.toContain('"@/lib/organizer-profiles"');
    expect(text).not.toContain('"@/lib/event-identity-overrides"');
  });
});
