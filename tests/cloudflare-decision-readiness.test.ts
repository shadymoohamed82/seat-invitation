/**
 * Cloudflare decision slice — R2 env diagnosis (safe prep, flag OFF).
 * The half-on shape is the danger: flag on + incomplete config
 * silently falls back to data URLs while the operator believes
 * photos moved. Diagnosis must name WHICH variable is missing or
 * malformed, by code only — never echo a value (secrets included).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  diagnoseObjectStorageEnv,
  objectStorageConfig,
} from "@/lib/object-storage";

const FULL = {
  R2_ENDPOINT: "https://abc123.r2.cloudflarestorage.com",
  R2_BUCKET: "seat-photos",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
};

describe("diagnoseObjectStorageEnv — states", () => {
  it("off-clean: nothing set (today's production shape)", () => {
    expect(diagnoseObjectStorageEnv({})).toEqual({ state: "off-clean", issues: [] });
    expect(diagnoseObjectStorageEnv({ PHOTO_OBJECT_STORAGE: "off" }).state).toBe("off-clean");
  });
  it("config-present default: complete config engages; explicit off holds staged", () => {
    expect(diagnoseObjectStorageEnv(FULL)).toEqual({ state: "on-configured", issues: [] });
    expect(objectStorageConfig(FULL)).not.toBeNull();
    const held = { PHOTO_OBJECT_STORAGE: "off", ...FULL };
    expect(diagnoseObjectStorageEnv(held)).toEqual({ state: "off-staged", issues: [] });
    expect(objectStorageConfig(held)).toBeNull(); // explicit hold = inert
  });
  it("partial config named per variable, never engages", () => {
    const d = diagnoseObjectStorageEnv({ R2_BUCKET: "seat-photos" });
    expect(d.state).toBe("on-incomplete");
    expect(objectStorageConfig({ R2_BUCKET: "seat-photos" })).toBeNull();
    expect(d.issues).toContain("MISSING_R2_ENDPOINT");
    expect(d.issues).toContain("MISSING_R2_ACCESS_KEY_ID");
    expect(d.issues).toContain("MISSING_R2_SECRET_ACCESS_KEY");
    expect(d.issues).not.toContain("MISSING_R2_BUCKET");
  });
  it("flag-ignored: typo value engages nothing and is named", () => {
    const d = diagnoseObjectStorageEnv({ PHOTO_OBJECT_STORAGE: "on", ...FULL });
    expect(d.state).toBe("flag-ignored");
    expect(d.issues).toContain("FLAG_VALUE_IGNORED");
    expect(objectStorageConfig({ PHOTO_OBJECT_STORAGE: "on", ...FULL })).toBeNull();
  });
  it("on-incomplete: flag on, vars missing — the silent-fallback shape", () => {
    const d = diagnoseObjectStorageEnv({
      PHOTO_OBJECT_STORAGE: "1",
      R2_ENDPOINT: FULL.R2_ENDPOINT,
    });
    expect(d.state).toBe("on-incomplete");
    expect(d.issues).toEqual(
      expect.arrayContaining([
        "MISSING_R2_BUCKET",
        "MISSING_R2_ACCESS_KEY_ID",
        "MISSING_R2_SECRET_ACCESS_KEY",
      ]),
    );
  });
  it("on-malformed: all present but endpoint/bucket/region malformed", () => {
    const bad = diagnoseObjectStorageEnv({
      PHOTO_OBJECT_STORAGE: "1", ...FULL,
      R2_ENDPOINT: "https://evil.example.com",
    });
    expect(bad.state).toBe("on-malformed");
    expect(bad.issues).toContain("MALFORMED_R2_ENDPOINT");
    const bucket = diagnoseObjectStorageEnv({
      PHOTO_OBJECT_STORAGE: "1", ...FULL, R2_BUCKET: "Bad_Bucket!",
    });
    expect(bucket.issues).toContain("MALFORMED_R2_BUCKET");
    const region = diagnoseObjectStorageEnv({
      PHOTO_OBJECT_STORAGE: "1", ...FULL, R2_REGION: "auto; rm -rf",
    });
    expect(region.state).toBe("on-malformed");
    expect(region.issues).toContain("MALFORMED_R2_REGION");
  });
  it("endpoint with port/query/fragment is malformed, not silently rewritten", () => {
    for (const ep of [
      "https://abc123.r2.cloudflarestorage.com:8443",
      "https://abc123.r2.cloudflarestorage.com/?x=1",
      "https://abc123.r2.cloudflarestorage.com/#frag",
      "http://abc123.r2.cloudflarestorage.com",
      "https://user:pass@abc123.r2.cloudflarestorage.com",
    ]) {
      const env = { PHOTO_OBJECT_STORAGE: "1", ...FULL, R2_ENDPOINT: ep };
      expect(diagnoseObjectStorageEnv(env).issues, ep).toContain("MALFORMED_R2_ENDPOINT");
      expect(objectStorageConfig(env), ep).toBeNull();
    }
  });
  it("on-configured only when config truly engages (diagnosis/config agree)", () => {
    const env = { PHOTO_OBJECT_STORAGE: "1", ...FULL };
    expect(diagnoseObjectStorageEnv(env)).toEqual({ state: "on-configured", issues: [] });
    expect(objectStorageConfig(env)).not.toBeNull();
    // Whitespace-only counts as missing, never as a credential.
    const blank = { PHOTO_OBJECT_STORAGE: "1", ...FULL, R2_SECRET_ACCESS_KEY: "  " };
    expect(diagnoseObjectStorageEnv(blank).state).toBe("on-incomplete");
    expect(objectStorageConfig(blank)).toBeNull();
  });
  it("never echoes values — codes and state only", () => {
    const d = diagnoseObjectStorageEnv({
      PHOTO_OBJECT_STORAGE: "1", ...FULL,
      R2_ENDPOINT: "https://evil.example.com/secret-path",
    });
    const printed = JSON.stringify(d);
    expect(printed).not.toContain("test-secret-key");
    expect(printed).not.toContain("test-access-key");
    expect(printed).not.toContain("evil.example.com");
    expect(printed).not.toContain("seat-photos");
  });
});

describe("cloudflare decision doc + env inventory", () => {
  const doc = readFileSync("docs/cloudflare-decision.md", "utf8");
  it("carries the plain Arabic summary and now/later/never verdict", () => {
    expect(doc).toContain("الخلاصة");
    expect(doc).toContain("Adopt later");
    expect(doc).toContain("Never");
    expect(doc).toContain("PHOTO_OBJECT_STORAGE");
  });
  it(".env.example names the R2 vars, commented, with no values", () => {
    const env = readFileSync(".env.example", "utf8");
    for (const name of [
      "PHOTO_OBJECT_STORAGE", "R2_ENDPOINT", "R2_BUCKET",
      "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY",
    ]) {
      expect(env, name).toMatch(new RegExp(`^# ${name}=`, "m"));
    }
  });
});
