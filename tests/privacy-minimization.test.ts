/**
 * Privacy slice A — minimisation audit fixes.
 *
 * Shady: we must not know/keep guests'/clients' data beyond the
 * purpose. Each test pins a real leak found in the audit:
 * - log funnel redacted only 43-char tokens + ?host= — phones,
 *   emails, entry codes, sensitive params and personal-data meta
 *   keys passed through verbatim;
 * - Sentry scrub missed bare entry codes;
 * - stripPII missed spaced Egyptian mobiles, Arabic-Indic-digit
 *   mobiles and lowercase entry codes (all reach the model);
 * - the guest Q&A prompt sent the guest's name to the model;
 * - the write prompt stripped only inviteText/extraLine, not the
 *   other host-typed fact fields;
 * - bulk-guest audit detail persisted guest NAME copies in the
 *   never-deleted trail (undo needs ids only).
 * All values here are invented fixtures, never real data.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import fs from "node:fs";
import { logError, redactSecrets } from "@/lib/logger";
import { scrubForSentry } from "@/lib/sentry";
import { stripPII, containsInventedContact } from "@/lib/ai-strip";
import { buildGuestQaPrompt, type GuestFacts } from "@/lib/shared/guest-qa";
import { buildWritePrompt } from "@/features/ai";

const spies: Array<ReturnType<typeof vi.spyOn>> = [];
afterEach(() => {
  for (const s of spies) s.mockRestore();
  spies.length = 0;
});

function captureError(): string[] {
  const lines: string[] = [];
  spies.push(
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    }),
  );
  return lines;
}

describe("log funnel minimisation", () => {
  it("redacts phones, emails and entry codes from messages", () => {
    const out = redactSecrets(
      "guest 0100 123 4567 / +20 100 123 4567 / host@example.com / code ML-7K2Q-48 end",
    );
    expect(out).not.toContain("0100 123 4567");
    expect(out).not.toContain("100 123 4567");
    expect(out).not.toContain("host@example.com");
    expect(out).not.toContain("ML-7K2Q-48");
    expect(out).toContain("end");
  });

  it("redacts sensitive params but keeps the rest of the URL diagnosable", () => {
    const out = redactSecrets(
      "GET /invite/x?token=abc123&tab=guests&phone=01001234567 failed",
    );
    expect(out).not.toContain("abc123");
    expect(out).not.toContain("01001234567");
    expect(out).toContain("tab=guests");
  });

  it("redacts personal-data meta values by key, keeps counts and errorName", () => {
    const lines = captureError();
    logError("api.error", {
      route: "/api/test",
      message: "boom",
      meta: {
        guestName: "Invented Guest",
        phone: "01001234567",
        entryCode: "ML-7K2Q-48",
        count: 3,
        errorName: "TypeError",
      },
    });
    expect(lines[0]).not.toContain("Invented Guest");
    expect(lines[0]).not.toContain("01001234567");
    expect(lines[0]).not.toContain("ML-7K2Q-48");
    expect(lines[0]).toContain('"count":3');
    expect(lines[0]).toContain("TypeError");
  });

  it("redacts a raw URL smuggled into route and a personal requestId", () => {
    const lines = captureError();
    logError("api.error", {
      route: "POST /api/invite/ML-7K2Q-48?host=supersecretvalue",
      requestId: "host@example.com",
      message: "boom",
    });
    expect(lines[0]).not.toContain("ML-7K2Q-48");
    expect(lines[0]).not.toContain("supersecretvalue");
    expect(lines[0]).not.toContain("host@example.com");
  });

  it("leaves dates, counts and hashes readable", () => {
    const msg = "120 guests on March 14, 2027, hash " + "c".repeat(64);
    expect(redactSecrets(msg)).toBe(msg);
  });
});

describe("sentry scrub minimisation", () => {
  it("redacts a bare entry code", () => {
    expect(scrubForSentry("door code ML-7K2Q-48 refused")).not.toContain(
      "ML-7K2Q-48",
    );
  });
});

describe("stripPII minimisation (AI prompt boundary)", () => {
  it("strips spaced/dashed Egyptian mobiles", () => {
    expect(stripPII("call 0100 123 4567 please")).not.toContain("0100");
    expect(stripPII("call 010-0123-4567 please")).not.toContain("0123");
    expect(containsInventedContact("call 0100 123 4567")).toBe(true);
  });

  it("strips Arabic-Indic-digit mobiles but keeps Arabic dates", () => {
    expect(stripPII("رقمي ٠١٠٠١٢٣٤٥٦٧")).not.toContain("٠١٠٠١٢٣٤٥٦٧");
    expect(stripPII("السبت ١٤ مارس ٢٠٢٧")).toContain("١٤ مارس ٢٠٢٧");
  });

  it("strips lowercase entry codes", () => {
    expect(stripPII("code ml-7k2q-48")).not.toContain("ml-7k2q-48");
  });
});

describe("AI prompt minimisation", () => {
  const facts: GuestFacts = {
    guestName: "Invented Guest",
    status: "CONFIRMED",
    partySize: 2,
    eventName: "Invented Night",
    dateText: "March 14, 2027",
    timeText: "7:00 PM",
    venueName: "Invented Hall",
    venueCity: "Cairo",
    seatLabels: [],
    mealLabel: null,
    mealOptions: [],
    doorMode: "qr",
    approvalExpectation: null,
    doorsTime: "",
    locationNote: "",
    dress: "",
    parking: "",
    children: "",
    mapsUrl: "",
  } as GuestFacts;

  it("guest Q&A prompt carries party/status, never the guest name", () => {
    const prompt = buildGuestQaPrompt("where do I park?", facts, "en");
    expect(prompt).not.toContain("Invented Guest");
    expect(prompt).toContain("party of 2");
  });

  it("write prompt strips phone/email/code from every fact field", () => {
    const prompt = buildWritePrompt("invitation", "warm", "en", {
      eventName: "Night 0100 123 4567",
      dateText: "March 14, 2027",
      timeText: "7:00 PM",
      venueName: "Hall host@example.com",
      venueCity: "Cairo",
      mealOptions: ["Meat ML-7K2Q-48"],
      inviteText: "welcome",
      organizerName: "Organizer 01001234567",
      extraLine: null,
    });
    expect(prompt).not.toContain("0100 123 4567");
    expect(prompt).not.toContain("host@example.com");
    expect(prompt).not.toContain("ML-7K2Q-48");
    expect(prompt).not.toContain("01001234567");
    expect(prompt).toContain("March 14, 2027");
  });
});

describe("audit detail minimisation (source guards)", () => {
  it("bulk audit detail persists ids only, never name copies", () => {
    const src = fs.readFileSync(
      new URL("../src/features/guests/bulk.ts", import.meta.url),
      "utf8",
    );
    // The persisted shape is BulkAuditGuest (id + previous values);
    // the audit JSON is built from that mapping, not from `affected`.
    expect(src).toContain("interface BulkAuditGuest");
    expect(src).not.toContain("guests: affected,");
  });

  it("AI chat stream never logs the raw error object", () => {
    const src = fs.readFileSync(
      new URL("../src/app/api/ai/chat/chat-stream.ts", import.meta.url),
      "utf8",
    );
    expect(src).not.toMatch(/console\.(log|warn|error|info|debug)/);
    expect(src).toContain("logError(");
  });

  it("recordAudit scrubs detail at the funnel", () => {
    const src = fs.readFileSync(
      new URL("../src/lib/audit.ts", import.meta.url),
      "utf8",
    );
    expect(src).toContain("redactSecrets(detail)");
  });
});
