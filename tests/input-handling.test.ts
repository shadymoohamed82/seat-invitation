/**
 * All-inputs slice C: every text-ish input a human can type/paste —
 * normalize what they meant, refuse calmly what is truly invalid,
 * never silently corrupt. Red→green for the gaps verified in code.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalPhone, normalizeEntryCode, normalizeHttpsUrl, normalizePin,
  parseCountInput, normalizeDateTimeInput,
} from "@/lib/shared/input-normalize";
import {
  cleanText, emailSchema, entryCodeSchema, eventDateSchema, nameSchema,
} from "@/lib/sanitize";
import { isEntryCodeFormat } from "@/lib/entry-code";
import { validateWeddingFilm, emptyWeddingFilm } from "@/lib/shared/wedding-film";
import { eventSettingsBodySchema } from "@/lib/shared/api-schemas/events";
import { guestActionBodySchema } from "@/lib/shared/api-schemas/guests";
import { inviteResendBodySchema } from "@/lib/shared/api-schemas/invite";
import { aiChatBodySchema } from "@/lib/ai-create-schema";
import { hashRecoveryCode } from "@/lib/host-recovery";
import { doorPinMatches, hashDoorPin } from "@/features/events";

describe("phone: Egyptian + international shapes canonicalize to one form", () => {
  const eg = "+201001234567";
  it.each([
    "01001234567", "+20 100 123 4567", "00201001234567", "0020 100 123 4567",
    "201001234567", "+20 0100 123 4567", "0020 01001234567", "0100-123-4567", "(0100) 123 4567", "٠١٠٠١٢٣٤٥٦٧",
    "+٢٠ ١٠٠ ١٢٣ ٤٥٦٧", " 0100 123 4567 ", "0100.123.4567",
  ])("%s -> canonical", (raw) => expect(canonicalPhone(raw)).toBe(eg));
  it("keeps a non-Egyptian international number", () => {
    expect(canonicalPhone("+1 (555) 123-4567")).toBe("+15551234567");
    expect(canonicalPhone("0044 20 7946 0958")).toBe("+442079460958");
  });
  it.each(["", "abc", "0100", "010012345678", "+20 100", "call me 01001234567", "0212345678x"])
    ("refuses %s", (raw) => expect(canonicalPhone(raw)).toBeNull());
  it("set-phone schema canonicalizes and refuses letters calmly", () => {
    expect(guestActionBodySchema.parse({ action: "set-phone", phone: "٠١٠٠ ١٢٣ ٤٥٦٧" }).phone).toBe(eg);
    expect(guestActionBodySchema.parse({ action: "set-phone", phone: "" }).phone).toBe("");
    expect(guestActionBodySchema.safeParse({ action: "set-phone", phone: "not a phone" }).success).toBe(false);
  });
  it("resend schema canonicalizes phone + entry code", () => {
    const p = inviteResendBodySchema.parse({ name: "Sara", phone: "0100 123 4567", eventId: "e1" });
    expect(p.phone).toBe(eg);
    const c = inviteResendBodySchema.parse({ name: "Sara", entryCode: "qw xr95 pp" });
    expect(c.entryCode).toBe("QW-XR95-PP");
  });
});

describe("entry code / PIN / recovery code typed on an Arabic keyboard", () => {
  it("normalizes case, spaces, missing dashes, Arabic-Indic digits", () => {
    expect(normalizeEntryCode("qw-xr95-pp")).toBe("QW-XR95-PP");
    expect(normalizeEntryCode("QWXR95PP")).toBe("QW-XR95-PP");
    expect(normalizeEntryCode(" QW XR٩٥ PP ")).toBe("QW-XR95-PP");
    expect(entryCodeSchema.parse("qw xr95 pp")).toBe("QW-XR95-PP");
    expect(isEntryCodeFormat("qw xr95 pp")).toBe(true);
  });
  it("refuses junk instead of silently stripping it into a different code", () => {
    expect(normalizeEntryCode("QW-XR95-PP!")).toBeNull();
    expect(normalizeEntryCode("QW-XR95-P")).toBeNull();
    expect(entryCodeSchema.safeParse("QW-XR95-PP-EXTRA").success).toBe(false);
  });
  it("PIN: Arabic digits are the same PIN at set and at the door", () => {
    expect(normalizePin("١٢٣٤")).toBe("1234");
    expect(normalizePin(" 12 34 ")).toBe("1234");
    expect(normalizePin("12a4")).toBeNull();
    expect(eventSettingsBodySchema.parse({ doorPin: "١٢٣٤" }).doorPin).toBe("1234");
    expect(doorPinMatches(hashDoorPin("1234"), "١٢٣٤")).toBe(true);
    expect(doorPinMatches("1234", "١٢٣٤")).toBe(true); // legacy plaintext row
    expect(doorPinMatches(hashDoorPin("1234"), "1235")).toBe(false);
  });
  it("recovery code: Arabic digits hash the same", () => {
    expect(hashRecoveryCode("k7q2-٩x4m-3p8d")).toBe(hashRecoveryCode("K7Q2-9X4M-3P8D"));
  });
});

describe("URLs a host pastes (maps / gift links)", () => {
  it("adds https to a bare domain / short link, upgrades http", () => {
    expect(normalizeHttpsUrl("maps.app.goo.gl/abc123")).toBe("https://maps.app.goo.gl/abc123");
    expect(normalizeHttpsUrl("www.google.com/maps/place/X")).toBe("https://www.google.com/maps/place/X");
    expect(normalizeHttpsUrl("http://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(normalizeHttpsUrl("  https://maps.app.goo.gl/abc  ")).toBe("https://maps.app.goo.gl/abc");
  });
  it.each(["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "not a url", "https://user:pass@evil.example/x", ""])
    ("refuses %s", (raw) => expect(normalizeHttpsUrl(raw)).toBeNull());
  it("wedding film: bare maps link saves normalized; javascript: refused", () => {
    const film = { ...emptyWeddingFilm(), mapsUrl: "maps.app.goo.gl/abc123",
      giftLinks: [{ label: "Registry", url: "example.com/gifts" }] };
    const ok = validateWeddingFilm(film);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.film.mapsUrl).toBe("https://maps.app.goo.gl/abc123");
      expect(ok.film.giftLinks[0].url).toBe("https://example.com/gifts");
    }
    const bad = validateWeddingFilm({ ...emptyWeddingFilm(), mapsUrl: "javascript:alert(1)" });
    expect(bad.ok).toBe(false);
  });
});

describe("dates/times", () => {
  it("Arabic-Indic digits, unpadded parts and 12-hour clock normalize", () => {
    expect(normalizeDateTimeInput("٢٠٢٧-٠٢-٠٣T١٩:٠٥")).toBe("2027-02-03T19:05");
    expect(normalizeDateTimeInput("2027-2-3 7:05 PM")).toBe("2027-02-03T19:05");
    expect(normalizeDateTimeInput("2027-02-03 ٧:٠٥ م")).toBe("2027-02-03T19:05");
    expect(normalizeDateTimeInput("2027-02-03T12:00 AM")).toBe("2027-02-03T00:00");
    expect(eventDateSchema.parse("٢٠٢٧-٠٢-٠٣T١٩:٠٥")).toBe("2027-02-03T19:05");
  });
  it("impossible dates are refused, never rolled forward", () => {
    expect(eventDateSchema.safeParse("2027-02-30T19:00").success).toBe(false);
    expect(eventSettingsBodySchema.safeParse({ numbersDeadline: "2027-02-30T19:00" }).success).toBe(false);
    expect(eventSettingsBodySchema.parse({ numbersDeadline: "٢٠٢٧-٠٢-٠٣T١٩:٠٠" }).numbersDeadline)
      .toBe("2027-02-03T19:00");
  });
});

describe("counts typed as text", () => {
  it("Arabic digits, commas and thousands separators parse", () => {
    expect(parseCountInput("١٠٠")).toBe(100);
    expect(parseCountInput("1,000")).toBe(1000);
    expect(parseCountInput("١٬٠٠٠")).toBe(1000);
    expect(parseCountInput(" 42 ")).toBe(42);
    expect(parseCountInput("10.0")).toBe(10);
  });
  it.each(["", "10.5", "-3", "abc", "1e3", "١٠٫٥"])
    ("refuses %s (never rounds silently)", (raw) => expect(parseCountInput(raw)).toBeNull());
});

describe("names / free text / email", () => {
  it("bidi and invisible marks are stripped, real names keep emoji", () => {
    expect(cleanText("Ahmed\u202Eevil\u2069")).toBe("Ahmedevil");
    expect(cleanText("\u200B\uFEFF")).toBe("");
    expect(nameSchema.parse("  سارة 🎉 ")).toBe("سارة 🎉");
  });
  it("a name with no letter or number is refused, not stored invisible", () => {
    expect(nameSchema.safeParse("   ").success).toBe(false);
    expect(nameSchema.safeParse("\u200B\u200C").success).toBe(false);
    expect(nameSchema.safeParse("🎉🎉").success).toBe(false);
    expect(nameSchema.safeParse("x".repeat(121)).success).toBe(false);
  });
  it("email: case, spaces, plus-addressing, invisible paste marks", () => {
    expect(emailSchema.parse("  Dana+Wedding@Example.COM ")).toBe("dana+wedding@example.com");
    expect(emailSchema.parse("\u200Bdana@example.com")).toBe("dana@example.com");
    expect(emailSchema.safeParse("dana @example.com").success).toBe(false);
    expect(emailSchema.safeParse("dana@example").success).toBe(false);
  });
});

describe("AI describe text", () => {
  it("whitespace-only is empty; huge is refused; real text trims", () => {
    const base = { capability: "writing", pageKind: "new", language: "en" } as const;
    expect(aiChatBodySchema.safeParse({ ...base, message: "   " }).success).toBe(false);
    expect(aiChatBodySchema.safeParse({ ...base, message: "x".repeat(2001) }).success).toBe(false);
    expect(aiChatBodySchema.parse({ ...base, message: "  a garden wedding  " }).message)
      .toBe("a garden wedding");
  });
});

describe("wa.me digits", () => {
  it("local and Arabic-digit numbers dial with the country code", async () => {
    const { whatsappDigits } = await import("@/lib/shared/input-normalize");
    expect(whatsappDigits("01001234567")).toBe("201001234567");
    expect(whatsappDigits("٠١٠٠١٢٣٤٥٦٧")).toBe("201001234567");
    expect(whatsappDigits("+1 555 123 4567")).toBe("15551234567");
    expect(whatsappDigits("not a phone")).toBeNull();
    expect(whatsappDigits(null)).toBeNull();
  });
});
