/**
 * Step 1 (1a): the effective-identity mark precedence table.
 *
 * resolveEffectiveIdentity's mark decision used to be nested
 * ternaries inside a 75-line function; it is now a data table
 * (MARK_PRECEDENCE in identity-resolution.ts) walked by resolveMark.
 * This file pins the table through the public resolver — every
 * mode × logo-state combination — so a table edit that changes a
 * mark fails here first. Behaviour is unchanged from the pre-table
 * code (the o5 precedence tests in tests/event-identity-o5.test.ts
 * pin the same behaviour at the resolver level).
 */
import { describe, expect, it } from "vitest";
import {
  PublicOrganizerProfile,
  resolveEffectiveIdentity,
  type EffectiveOrganizerIdentity,
  type EventIdentityOverride,
} from "@/features/organizer";
// PublicOrganizerProfile moves to the feature index in 1c (profiles.ts);
// until then the type comes from its lib home.

const LOGO_BYTES = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function profile(over: Partial<PublicOrganizerProfile> = {}): PublicOrganizerProfile {
  return {
    displayName: "Meridian Labs",
    displayNameAr: null,
    organizationName: null,
    organizationNameAr: null,
    colours: null,
    logo: null,
    hasLogo: false,
    showOnInvitations: true,
    ...over,
  };
}

function override(
  over: Partial<EventIdentityOverride> = {},
): EventIdentityOverride {
  return {
    showOnInvitations: null,
    displayName: null,
    displayNameAr: null,
    markMode: null,
    ...over,
  };
}

describe("mark precedence table (resolveEffectiveIdentity)", () => {
  it("default + logo bytes present -> logo, and the bytes ride", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: LOGO_BYTES, hasLogo: true }),
      override(),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("logo");
    expect(got.logo).toBe(LOGO_BYTES);
    expect(got.hasLogo).toBe(true);
  });

  it("default + hasLogo but no bytes -> monogram (never a mark that cannot render)", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: null, hasLogo: true }),
      override(),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("monogram");
    expect(got.logo).toBeNull();
  });

  it("default + no logo at all -> monogram", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: null, hasLogo: false }),
      override(),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("monogram");
    expect(got.logo).toBeNull();
  });

  it("monogram + logo bytes present -> monogram; the bytes never ride", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: LOGO_BYTES, hasLogo: true }),
      override({ markMode: "monogram" }),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("monogram");
    expect(got.logo).toBeNull();
  });

  it("monogram + no name to take it from -> none (via the no-name guard)", () => {
    const got = resolveEffectiveIdentity(
      profile({
        displayName: null,
        displayNameAr: null,
        organizationName: null,
        organizationNameAr: null,
        logo: LOGO_BYTES,
        hasLogo: true,
      }),
      override({ markMode: "monogram" }),
    );
    expect(got).toBeNull();
  });

  it("none + logo bytes present -> none; the bytes never ride", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: LOGO_BYTES, hasLogo: true }),
      override({ markMode: "none" }),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("none");
    expect(got.logo).toBeNull();
  });

  it("default + override name pair -> logo still wins, names come from the override", () => {
    const got = resolveEffectiveIdentity(
      profile({ logo: LOGO_BYTES, hasLogo: true }),
      override({ displayName: "Custom Host", displayNameAr: null }),
    ) as EffectiveOrganizerIdentity;
    expect(got.mark).toBe("logo");
    expect(got.displayName).toBe("Custom Host");
    expect(got.organizationName).toBeNull();
  });

  it("the accent rides through untouched by the mark table", () => {
    const got = resolveEffectiveIdentity(
      profile({ colours: { accent: "#C9A227" } }),
      override(),
    ) as EffectiveOrganizerIdentity;
    expect(got.accent).toBe("#C9A227");
    expect(got.mark).toBe("monogram");
  });
});
