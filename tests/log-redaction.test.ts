/**
 * Wave 5 — P2-12 follow-up (coordinator): log redaction backstop.
 *
 * Worker F proved no current code path puts a host secret into a
 * log line, but `handleError` logs unknown error messages verbatim
 * (src/lib/api.ts), so a future interpolation would leak. The logger
 * is the single funnel every log line passes through, so it redacts
 * credential-shaped substrings there: any `?host=`/`&host=` value,
 * and any standalone 43-char base64url token (host secrets, session
 * tokens and CSRF tokens are all 32 random bytes rendered base64url).
 *
 * Regression shape: each test FAILS before the fix (the raw token
 * appears in the captured log line) and PASSES after. The tokens
 * here are generated per run and never correspond to a real secret.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { logError, logInfo, logWarn, redactSecrets } from "@/lib/logger";

/** A well-formed 43-char base64url token, same shape as a host secret. */
function fakeToken(): string {
  return randomBytes(32).toString("base64url");
}

const spies: Array<ReturnType<typeof vi.spyOn>> = [];
afterEach(() => {
  for (const s of spies) s.mockRestore();
  spies.length = 0;
});

function captureError(): string[] {
  const lines: string[] = [];
  spies.push(vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    lines.push(String(args[0]));
  }));
  return lines;
}

describe("log redaction (P2-12 follow-up)", () => {
  it("redacts a bare 43-char token from an error log line", () => {
    const lines = captureError();
    const token = fakeToken();
    logError("api.error", { route: "/api/test", message: `boom ${token} end` });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(token);
    expect(lines[0]).toContain("[REDACTED]");
    expect(lines[0]).toContain("boom");
  });

  it("redacts a ?host= value but keeps the rest of the URL", () => {
    const lines = captureError();
    const token = fakeToken();
    logError("api.error", {
      route: "/api/test",
      message: `GET /events/abc?host=${token}&tab=dashboard failed`,
    });
    expect(lines[0]).not.toContain(token);
    expect(lines[0]).toContain("?host=[REDACTED]&tab=dashboard");
  });

  it("redacts credential-shaped strings inside meta too", () => {
    const lines = captureError();
    const token = fakeToken();
    logError("api.error", {
      route: "/api/test",
      message: "boom",
      meta: { detail: `saw ${token}`, count: 3 },
    });
    expect(lines[0]).not.toContain(token);
    expect(lines[0]).toContain("[REDACTED]");
    expect(lines[0]).toContain('"count":3');
  });

  it("redacts through logWarn/logInfo as well — one funnel", () => {
    const lines: string[] = [];
    spies.push(vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    }));
    const token = fakeToken();
    logWarn("test.warn", { message: `note ${token}` });
    expect(lines[0]).not.toContain(token);
    expect(lines[0]).toContain("[REDACTED]");
    // logInfo writes via console.log, same funnel:
    const infoLines: string[] = [];
    spies.push(vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      infoLines.push(String(args[0]));
    }));
    logInfo("test.info", { message: `note ${token}` });
    expect(infoLines[0]).not.toContain(token);
  });

  it("leaves ordinary text, short/long words and hashes untouched", () => {
    // 42- and 44-char base64url words are NOT the 43-char token shape.
    const short42 = "a".repeat(42);
    const long44 = "b".repeat(44);
    // A 64-char SHA-256 hex hash must survive (hashes are not credentials).
    const hash64 = "c".repeat(64);
    const msg = `plain words ${short42} ${long44} ${hash64} end`;
    expect(redactSecrets(msg)).toBe(msg);
    expect(redactSecrets("no secrets here")).toBe("no secrets here");
  });
});

describe("log redaction: Direction 3 AI surfaces (stage 1)", () => {
  // The AI route and feature code log NOTHING — no draft text, no
  // prompt, no phone, no token ever reaches a log line, so there is
  // nothing for the funnel to redact. This is a source guard: the
  // moment a future change adds a log call to the AI surface, this
  // test fails and the call gets reviewed before it can leak.
  it("the AI route and feature code contain no logging calls", () => {
    const files = [
      "../src/app/api/ai/write/route.ts",
      "../src/features/ai/index.ts",
      "../src/lib/ai-strip.ts",
      "../src/features/ai/create.ts",
      "../src/features/ai/types.ts",
    ];
    for (const f of files) {
      const src = fs.readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src, `${f} must not log`).not.toMatch(/\bconsole\.(log|warn|error|info|debug)\b/);
      expect(src, `${f} must not log`).not.toMatch(/\blog(Error|Warn|Info|Event)\b/);
    }
  });

  // Belt and braces: if a future change DOES log from the AI surface,
  // the shared funnel still redacts credential shapes — a token in an
  // AI-shaped error line is replaced, while the route, the refusal
  // code and the (metadata-only) model facts stay readable.
  it("the funnel redacts a token in an AI-shaped error line", () => {
    const lines = captureError();
    const token = fakeToken();
    logError("api.error", {
      route: "/api/ai/write",
      // The refusal code rides in the message: LogEvent has no
      // refusalCode field, and the test asserts the code stays
      // readable in the line after redaction.
      message: `draft failed (R-MODEL) for event abc scope ${token} end`,
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(token);
    expect(lines[0]).toContain("[REDACTED]");
    expect(lines[0]).toContain("/api/ai/write");
    expect(lines[0]).toContain("R-MODEL");
  });
});
