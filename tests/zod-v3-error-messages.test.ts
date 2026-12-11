/**
 * Zod 3 -> 4 migration (2026-12-11): the v3 default-error-wording pin.
 *
 * zod 4 reworded every DEFAULT error message (B1) and renamed two issue
 * codes (`invalid_string` -> `invalid_format`, `invalid_enum_value` ->
 * `invalid_value`). The repo pins the v3 wording globally via
 * `z.config({ customError })` in `src/lib/zod.ts` — the only place
 * default messages reach a user is `parseBody` (`src/lib/api.ts`).
 *
 * Every expected string below was captured from zod 3.25.76 BEFORE the
 * upgrade (capture probe, 56 generic shapes) and from the spike's
 * before/after probe of the real repo schemas (90 + 19 cases, verdicts
 * identical on v3/v4). If any of these fail, the pin regressed — do not
 * "fix" the expectation to the v4 wording; fix the pin.
 *
 * Deliberately NOT asserted here:
 * - v3 issue CODES (`invalid_string`, `invalid_enum_value`): v4 renamed
 *   them and no repo code reads `issue.code`, so the new codes stand.
 * - B3 (accepted): an array that is BOTH over-long AND has bad items
 *   reports only the length issue on v4 (v3 reported the length issue
 *   plus one per bad item). The first message and the verdict are
 *   unchanged; the shorter list is asserted below as the accepted
 *   behaviour, not as a regression.
 */
import { describe, expect, it } from "vitest";
import { z } from "@/lib/zod";
import {
  customQuestionsSchema,
  emailSchema,
  entryCodeSchema,
  eventDateSchema,
  futureEventDateSchema,
  idSchema,
  mealOptionsArSchema,
  nameSchema,
  tokenSchema,
} from "@/lib/sanitize";
import {
  organizerColoursSchema,
  organizerProfileInputSchema,
  profileNameField,
} from "@/lib/organizer-profiles";
import { eventIdentityOverrideInputSchema } from "@/lib/event-identity-overrides";
import { templateSnapshotSchema } from "@/lib/templates";

/** Messages of a failed parse, in order. Fails loudly on success. */
function messages(schema: z.ZodType<unknown>, value: unknown): string[] {
  const res = schema.safeParse(value);
  expect(res.success, `expected failure for ${JSON.stringify(value)}`).toBe(false);
  if (res.success) return [];
  return res.error.issues.map((i) => i.message);
}

function failsWith(schema: z.ZodType<unknown>, value: unknown, expected: string[]) {
  expect(messages(schema, value)).toEqual(expected);
}

describe("zod v3 default wording pin (B1)", () => {
  it("invalid_type: names the expected type, 'Required' for a missing value", () => {
    failsWith(z.string(), 42, ["Expected string, received number"]);
    failsWith(z.string(), null, ["Expected string, received null"]);
    failsWith(z.string(), undefined, ["Required"]);
    failsWith(z.string(), {}, ["Expected string, received object"]);
    failsWith(z.string(), [], ["Expected string, received array"]);
    failsWith(z.string(), true, ["Expected string, received boolean"]);
    failsWith(z.number(), "3", ["Expected number, received string"]);
    failsWith(z.number(), null, ["Expected number, received null"]);
    failsWith(z.number(), undefined, ["Required"]);
    failsWith(z.boolean(), 1, ["Expected boolean, received number"]);
    failsWith(z.array(z.string()), {}, ["Expected array, received object"]);
    failsWith(z.object({ a: z.string() }), [], ["Expected object, received array"]);
    failsWith(z.date(), "2027-01-01", ["Expected date, received string"]);
    failsWith(z.object({ a: z.string() }), {}, ["Required"]);
    failsWith(z.object({ n: z.number() }), {}, ["Required"]);
    failsWith(z.object({ b: z.boolean() }), {}, ["Required"]);
  });

  it("invalid_type: int failures say 'integer' / 'float', NaN says 'nan'", () => {
    failsWith(z.number().int(), 1.5, ["Expected integer, received float"]);
    failsWith(z.number().int(), NaN, ["Expected number, received nan"]);
  });

  it("too_small / too_big: v3 'must contain' / 'must be' wording", () => {
    failsWith(z.string().min(1), "", ["String must contain at least 1 character(s)"]);
    failsWith(z.string().min(5), "ab", ["String must contain at least 5 character(s)"]);
    failsWith(z.number().min(1), 0, ["Number must be greater than or equal to 1"]);
    failsWith(z.number().min(0.5), 0, ["Number must be greater than or equal to 0.5"]);
    failsWith(z.number().gt(0), 0, ["Number must be greater than 0"]);
    failsWith(z.number().positive(), 0, ["Number must be greater than 0"]);
    failsWith(z.array(z.string()).min(1), [], ["Array must contain at least 1 element(s)"]);
    failsWith(z.array(z.string()).min(3), ["a"], ["Array must contain at least 3 element(s)"]);
    failsWith(z.string().max(3), "abcd", ["String must contain at most 3 character(s)"]);
    failsWith(z.string().max(128), "x".repeat(129), [
      "String must contain at most 128 character(s)",
    ]);
    failsWith(z.number().max(10), 11, ["Number must be less than or equal to 10"]);
    failsWith(z.number().lt(10), 10, ["Number must be less than 10"]);
    failsWith(z.number().negative(), 0, ["Number must be less than 0"]);
    failsWith(z.array(z.string()).max(2), ["a", "b", "c"], [
      "Array must contain at most 2 element(s)",
    ]);
  });

  it("invalid_format: bare regex is 'Invalid', named formats keep their name", () => {
    failsWith(z.string().regex(/^\d+$/), "abc", ["Invalid"]);
    failsWith(z.string().email(), "not-an-email", ["Invalid email"]);
    failsWith(z.string().url(), "not-a-url", ["Invalid url"]);
    failsWith(z.string().uuid(), "not-a-uuid", ["Invalid uuid"]);
    failsWith(z.string().datetime(), "not-a-datetime", ["Invalid datetime"]);
    failsWith(z.string().startsWith("ab"), "xy", ['Invalid input: must start with "ab"']);
    failsWith(z.string().endsWith("zz"), "xy", ['Invalid input: must end with "zz"']);
    failsWith(z.string().includes("qq"), "xy", ['Invalid input: must include "qq"']);
    failsWith(z.string().cuid(), "not-a-cuid", ["Invalid cuid"]);
    failsWith(z.string().emoji(), "abc", ["Invalid emoji"]);
    failsWith(z.string().base64(), "!!!", ["Invalid base64"]);
    // The repo's only reachable bare-regex default: the theme hex
    // fields in POST/PATCH /api/events (no custom message there).
    failsWith(z.string().regex(/^#[0-9A-Fa-f]{6}$/), "red", ["Invalid"]);
  });

  it("invalid_value: enums and literals keep the v3 sentences", () => {
    failsWith(z.enum(["qr", "name-list"]), "sms", [
      "Invalid enum value. Expected 'qr' | 'name-list', received 'sms'",
    ]);
    failsWith(z.enum(["invitation", "reminder", "thank-you"]), "sms", [
      "Invalid enum value. Expected 'invitation' | 'reminder' | 'thank-you', received 'sms'",
    ]);
    failsWith(z.literal("on"), "off", ['Invalid literal value, expected "on"']);
  });

  it("unrecognized_keys: v3 plural + single quotes", () => {
    const strict = z.object({ a: z.string() }).strict();
    failsWith(strict, { a: "x", b: 1 }, ["Unrecognized key(s) in object: 'b'"]);
    failsWith(strict, { a: "x", b: 1, c: 2 }, ["Unrecognized key(s) in object: 'b', 'c'"]);
    failsWith(strict, { a: "x", b: 1, c: 2, d: 3 }, [
      "Unrecognized key(s) in object: 'b', 'c', 'd'",
    ]);
  });

  it("union, multipleOf and message-less custom issues say 'Invalid input'", () => {
    failsWith(z.union([z.string(), z.number()]), true, ["Invalid input"]);
    failsWith(z.number().multipleOf(5), 7, ["Number must be a multiple of 5"]);
    failsWith(z.string().refine(() => false), "x", ["Invalid input"]);
    failsWith(
      z.string().superRefine((_v, ctx) => {
        ctx.addIssue({ code: "custom" });
      }),
      "x",
      ["Invalid input"],
    );
  });

  it("custom messages are untouched by the pin", () => {
    failsWith(z.string().min(1, "Name is required"), "", ["Name is required"]);
    failsWith(z.string().regex(/^\d+$/, "Digits only"), "abc", ["Digits only"]);
    failsWith(z.string().refine(() => false, { message: "Nope" }), "x", ["Nope"]);
  });
});

describe("zod v3 wording pin on the real repo schemas", () => {
  it("sanitize: default messages on the shared field schemas", () => {
    failsWith(nameSchema, 42, ["Expected string, received number"]);
    failsWith(idSchema, "", ["String must contain at least 1 character(s)"]);
    failsWith(idSchema, "x".repeat(129), ["String must contain at most 128 character(s)"]);
    // Custom messages survive (code renamed, message identical).
    failsWith(tokenSchema, "abc", ["Invalid token"]);
    failsWith(tokenSchema, "a".repeat(19) + "!", ["Invalid token"]);
    failsWith(eventDateSchema, "", [
      "A date and time is required",
      "That date could not be read — pick it from the calendar",
    ]);
    failsWith(eventDateSchema, "2027-02-30T19:00:00", [
      "That date could not be read — pick it from the calendar",
    ]);
    failsWith(eventDateSchema, "tomorrow", [
      "That date could not be read — pick it from the calendar",
    ]);
    failsWith(futureEventDateSchema, "2020-01-01T10:00:00", [
      "That date is in the past — pick a future date and time",
    ]);
  });

  it("organizer colours: strict + refine, missing key is 'Required'", () => {
    failsWith(organizerColoursSchema, { accent: "red" }, [
      "The brand colour must be a hex colour like #C9A227",
      "That colour is too dark on black — pick a brighter accent",
    ]);
    failsWith(organizerColoursSchema, { accent: "#C9A227", other: 1 }, [
      "Unrecognized key(s) in object: 'other'",
    ]);
    failsWith(organizerColoursSchema, {}, ["Required"]);
    expect(organizerColoursSchema.safeParse({ accent: "#C9A227" }).success).toBe(true);
  });

  it("organizer profile input: enum + array-max defaults", () => {
    failsWith(organizerProfileInputSchema, { defaultDoorMode: "sms" }, [
      "Invalid enum value. Expected 'qr' | 'name-list', received 'sms'",
    ]);
    failsWith(organizerProfileInputSchema, { defaultMealOptions: Array(9).fill("Chicken") }, [
      "Too many meal options (max 8)",
    ]);
    failsWith(organizerProfileInputSchema, { logo: "https://example.com/x.png" }, [
      "Logo must be an image data URL",
    ]);
    failsWith(
      organizerProfileInputSchema,
      { logo: "data:image/png;base64," + "A".repeat(400001) },
      ["Logo is too large — at most 400,000 characters"],
    );
  });

  it("identity overrides: enum default", () => {
    failsWith(eventIdentityOverrideInputSchema, { markMode: "logo" }, [
      "Invalid enum value. Expected 'default' | 'monogram' | 'none', received 'logo'",
    ]);
  });

  it("templates: nested number/array defaults, .parse() still throws", () => {
    const goodSnapshot = {
      hall: {
        venueId: "v1",
        venueName: "Hall",
        isCustom: false,
        hallType: null,
        layout: [{ label: "T1", kind: "round", x: 10, y: 10, vip: false, seats: 8 }],
        theme: {
          bg: "#000000",
          surface: "#111111",
          ink: "#FFFFFF",
          muted: "#888888",
          gold: "#C9A227",
          goldDeep: "#8C6D1F",
          burgundy: "#800020",
        },
        features: null,
        photo: null,
        seatingOff: false,
      },
      mealOptions: ["Chicken"],
      mealOptionsAr: [""],
      linkMode: "private",
      generalOpen: false,
      seatCap: null,
      pickMode: "instant",
      autoApproveClean: true,
      inviteText: null,
      customQuestions: [],
      themeOverride: null,
      approvalExpectation: null,
      doorMode: "qr",
    };
    expect(templateSnapshotSchema.safeParse(goodSnapshot).success).toBe(true);
    failsWith(templateSnapshotSchema, { ...goodSnapshot, seatCap: 0 }, [
      "Number must be greater than or equal to 1",
    ]);
    failsWith(
      templateSnapshotSchema,
      { ...goodSnapshot, hall: { ...goodSnapshot.hall, layout: [] } },
      ["Array must contain at least 1 element(s)"],
    );
    expect(() => templateSnapshotSchema.parse({ ...goodSnapshot, doorMode: "sms" })).toThrow();
    try {
      templateSnapshotSchema.parse({ ...goodSnapshot, doorMode: "sms" });
      expect.unreachable("parse should have thrown");
    } catch (e) {
      const err = e as { issues?: Array<{ message: string }> };
      expect(err.issues?.map((i) => i.message)).toEqual([
        "Invalid enum value. Expected 'qr' | 'name-list', received 'sms'",
      ]);
    }
  });

  it("profileNameField: refine-after-optional still accepts empty, rejects long/wrong-script", () => {
    const enName = profileNameField("en");
    expect(enName.safeParse(undefined).success).toBe(true);
    expect(enName.safeParse(null).data).toBe(null);
    expect(enName.safeParse("").data).toBe(null);
    expect(enName.safeParse("   ").data).toBe(null);
    expect(enName.safeParse("  Shady  ").data).toBe("Shady");
    failsWith(enName, "x".repeat(121), ["Name is too long — at most 120 characters"]);
    failsWith(enName, "أحمد", [
      "The English name must use English letters — Arabic text would show up in the English invitation.",
    ]);
    const arName = profileNameField("ar");
    failsWith(arName, "Shady", [
      "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.",
    ]);
    expect(arName.safeParse("شادي").data).toBe("شادي");
  });

  it("route-shaped schemas: enum, int, default, strict (as used by /api/ai/*)", () => {
    const writeLike = z.object({
      kind: z.enum(["invitation", "reminder", "thank-you"]),
      tone: z.enum(["warm", "formal", "joyful"]).default("warm"),
      count: z.number().int().min(1).max(20),
    });
    const ok = writeLike.safeParse({ kind: "invitation", count: 3 });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.tone).toBe("warm");
    failsWith(writeLike, { kind: "sms", count: 3 }, [
      "Invalid enum value. Expected 'invitation' | 'reminder' | 'thank-you', received 'sms'",
    ]);
    failsWith(writeLike, { kind: "invitation", count: 0 }, [
      "Number must be greater than or equal to 1",
    ]);
    failsWith(writeLike, { kind: "invitation", count: 1.5 }, [
      "Expected integer, received float",
    ]);
    failsWith(writeLike, { kind: "invitation", count: "3" }, [
      "Expected number, received string",
    ]);
    failsWith(writeLike, { kind: "invitation" }, ["Required"]);
    const strictLike = z.object({ a: z.string().min(1) }).strict();
    failsWith(strictLike, { a: "x", b: 1 }, ["Unrecognized key(s) in object: 'b'"]);
    // Plain objects still strip unknown keys.
    const plain = writeLike.safeParse({ kind: "invitation", count: 3, extra: 1 } as never);
    expect(plain.success).toBe(true);
  });

  it("transforms still normalise (email, entry code, meal options)", () => {
    expect(emailSchema.safeParse("  Dana@Example.COM ").data).toBe("dana@example.com");
    expect(entryCodeSchema.safeParse(" ab-1234-cd ").data).toBe("AB-1234-CD");
    failsWith(mealOptionsArSchema, ["Chicken"], [
      "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.",
    ]);
  });
});

describe("B3 accepted delta: over-max arrays report only the length issue", () => {
  it("mealOptionsAr: 9 Latin items -> only 'Too many meal options (max 8)'", () => {
    // v3 reported 10 issues here (length + one per item); v4 short-circuits
    // item validation once the length check fails. First message and
    // verdict are unchanged — the shorter list is ACCEPTED, not a bug.
    expect(messages(mealOptionsArSchema, Array(9).fill("x"))).toEqual([
      "Too many meal options (max 8)",
    ]);
    expect(messages(customQuestionsSchema, ["a", "b", "c", "d", "e"])).toEqual([
      "Too many questions (max 4)",
    ]);
  });

  it("within-max arrays still report every per-item issue", () => {
    expect(messages(mealOptionsArSchema, Array(8).fill("x"))).toHaveLength(8);
    expect(messages(customQuestionsSchema, [""])).toEqual(["A question cannot be empty"]);
  });
});
