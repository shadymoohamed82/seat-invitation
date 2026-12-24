/**
 * Webhook rotation atomicity — secret rotation and the enable/
 * disable kill switch must be single-column atomic writes, never
 * a read-modify-write of the whole endpoint row.
 *
 * The races this pins: two concurrent rotations both read
 * version N and both write N+1, so both callers receive the SAME
 * secret and the previous secret stays a valid candidate — the
 * second rotation invalidated nothing. A rotation racing a
 * disable writes back its stale snapshot either way round: it
 * resurrects enabled=1 over the kill switch, or the disable
 * writes back the stale version and un-rotates the secret.
 * Invariant in every interleaving: each rotation lands its own
 * version, and a disable that raced a rotation ends disabled
 * AT the rotated version.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createWebhookEndpoint, deriveWebhookSecret, listWebhookEndpoints,
  rotateWebhookEndpoint, setWebhookEndpointEnabled,
  webhookSecretCandidates,
} from "@/lib/webhooks";
import { closeDb, __setDbForTests } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { useTempDb } from "./setup";

const MASTER = "test-master-key-at-least-32-characters-long";
const ENV = { WEBHOOK_MASTER_KEY: MASTER };
const URL_OK = "https://hooks.example.com/seat-events";

let seq = 0;
async function freshEndpoint() {
  seq += 1;
  const { account } = await createAccount(
    `wh-atomic-${seq}@example.test`, "correct-horse-battery");
  const { endpoint, secret } = await createWebhookEndpoint(
    account.id, URL_OK, { env: ENV });
  return { tenant: account.id, endpointId: endpoint.id, secret };
}

async function stored(tenant: string, endpointId: string) {
  const [found] = (await listWebhookEndpoints(tenant))
    .filter((e) => e.id === endpointId);
  return found;
}

beforeAll(async () => { await useTempDb(); });
afterAll(async () => { await __setDbForTests(null); await closeDb(); });

describe("webhook rotation atomicity", () => {
  it("concurrent rotations each land their own version and secret", async () => {
    const { tenant, endpointId, secret: v1 } = await freshEndpoint();
    const rotated = await Promise.all([
      rotateWebhookEndpoint(tenant, endpointId, { env: ENV }),
      rotateWebhookEndpoint(tenant, endpointId, { env: ENV }),
      rotateWebhookEndpoint(tenant, endpointId, { env: ENV }),
    ]);
    const versions = rotated
      .map((r) => r.endpoint.secretVersion).sort((a, b) => a - b);
    expect(versions).toEqual([2, 3, 4]);
    const secrets = rotated.map((r) => r.secret);
    expect(new Set(secrets).size).toBe(3);
    for (const r of rotated) {
      expect(r.secret).toBe(
        deriveWebhookSecret(MASTER, endpointId, r.endpoint.secretVersion));
    }
    expect((await stored(tenant, endpointId)).secretVersion).toBe(4);
    // Three rotations must have pushed v1 out of the candidate
    // window (current + previous only) — a collided rotation
    // leaves the old secret valid.
    expect(webhookSecretCandidates(MASTER, endpointId, 4))
      .not.toContain(v1);
  });

  it.each(["rotate-first", "disable-first"] as const)(
    "rotation racing disable (%s) ends disabled at the rotated version",
    async (order) => {
      const { tenant, endpointId } = await freshEndpoint();
      const rotate = () => rotateWebhookEndpoint(tenant, endpointId, { env: ENV });
      const disable = () =>
        setWebhookEndpointEnabled(tenant, endpointId, false, { env: ENV });
      const [first, second] = order === "rotate-first"
        ? await Promise.all([rotate(), disable()])
        : await Promise.all([disable(), rotate()]);
      const rotated = order === "rotate-first" ? first : second;
      expect("secret" in rotated && rotated.secret).toBe(
        deriveWebhookSecret(MASTER, endpointId, 2));
      const end = await stored(tenant, endpointId);
      // Kill switch wins AND the rotation is not undone.
      expect(end.enabled).toBe(false);
      expect(end.secretVersion).toBe(2);
    },
  );

  it("enable racing rotation does not revert the rotated version", async () => {
    const { tenant, endpointId } = await freshEndpoint();
    await setWebhookEndpointEnabled(tenant, endpointId, false, { env: ENV });
    await Promise.all([
      rotateWebhookEndpoint(tenant, endpointId, { env: ENV }),
      setWebhookEndpointEnabled(tenant, endpointId, true, { env: ENV }),
    ]);
    const end = await stored(tenant, endpointId);
    expect(end.enabled).toBe(true);
    expect(end.secretVersion).toBe(2);
  });

  it("foreign tenant rotate/disable read as not found, row untouched", async () => {
    const { tenant, endpointId } = await freshEndpoint();
    const { account: other } = await createAccount(
      `wh-atomic-foreign-${seq}@example.test`, "correct-horse-battery");
    await expect(rotateWebhookEndpoint(other.id, endpointId, { env: ENV }))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    await expect(
      setWebhookEndpointEnabled(other.id, endpointId, false, { env: ENV }))
      .rejects.toMatchObject({ code: "RUN_NOT_FOUND" });
    const end = await stored(tenant, endpointId);
    expect(end.enabled).toBe(true);
    expect(end.secretVersion).toBe(1);
  });
});
