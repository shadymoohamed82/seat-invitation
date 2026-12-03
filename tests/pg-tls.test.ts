/**
 * Wave 5 Worker D — P1-4 Postgres TLS verification.
 *
 * REGRESSION: createPgPool passed `ssl: { rejectUnauthorized: false }`,
 * so the production pool would accept ANY certificate for the Neon
 * host — encryption without authentication, i.e. a MITM could present
 * any cert and read the database traffic. Neon docs recommend
 * `sslmode=verify-full` (chain + hostname, system CA store); node-
 * postgres 8.23+ treats `sslmode=require` as verify-full too.
 *
 * The fix (src/lib/db.ts): verify by default
 * (`rejectUnauthorized: true`, system CA store — Neon serves a
 * publicly-trusted cert, so no custom CA is needed), strip any
 * `sslmode` out of the connection string first (pg silently ignores
 * the `ssl` object when the URL carries `sslmode`, so TLS must be
 * configured in exactly one place), and keep an explicit escape
 * hatch (`PG_SSL_VERIFY=0`) for emergency rollback only.
 *
 * The handshake proof here runs against a FAKE Postgres: a TCP
 * server that answers the Postgres SSLRequest with 'S' and then
 * upgrades to TLS with a server cert signed by a throwaway test CA
 * (openssl-generated in a temp dir). TLS verification happens
 * BEFORE any Postgres authentication, so a cert error vs a
 * post-handshake protocol error distinguishes "verification
 * enforced" from "verification skipped" without any real database
 * or credential. (The real-Postgres matrix — Postgres 16 + TLS +
 * custom CA, incl. the sslmode quirk — was run separately by hand;
 * see the Wave 5 Worker D report.)
 *
 * Skipped when `openssl` is unavailable (ubuntu-latest CI has it).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgPool } from "@/lib/db";

let HAS_OPENSSL = false;
try {
  execSync("openssl version", { stdio: "ignore" });
  HAS_OPENSSL = true;
} catch {
  HAS_OPENSSL = false;
}

const SSL_REQUEST_CODE = 80877103;

/** A fake Postgres that speaks only the SSLRequest handshake, then TLS. */
class FakeTlsPostgres {
  private server: net.Server;
  port = 0;
  constructor(
    private key: string,
    private cert: string,
  ) {
    this.server = net.createServer((socket) => {
      socket.once("data", (chunk) => {
        try {
          if (chunk.length >= 8 && chunk.readInt32BE(4) === SSL_REQUEST_CODE) {
            socket.write("S");
            const secure = new tls.TLSSocket(socket, {
              isServer: true,
              key,
              cert,
            });
            // TLS is up: the client now sends its Postgres startup
            // message. We never answer it — destroy the socket, so
            // the client fails with a post-handshake protocol error
            // (proving TLS verification already passed), not a
            // certificate error.
            secure.once("data", () => secure.destroy());
            secure.on("error", () => undefined);
          } else {
            socket.destroy();
          }
        } catch {
          socket.destroy();
        }
      });
      socket.on("error", () => undefined);
    });
  }
  async listen(): Promise<number> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.port = (this.server.address() as net.AddressInfo).port;
    return this.port;
  }
  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

function openssl(args: string, cwd: string): void {
  execSync(`openssl ${args}`, { cwd, stdio: "ignore" });
}

describe.skipIf(!HAS_OPENSSL)("P1-4 — createPgPool verifies the server certificate", () => {
  let dir: string;
  let caCert: string;
  let wrongCaCert: string;
  let serverKey: string;
  let serverCert: string;
  let mismatchedCert: string;
  let fake: FakeTlsPostgres;
  let fakeMismatch: FakeTlsPostgres;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-pg-tls-"));
    // Throwaway CA + server cert for CN=localhost / 127.0.0.1.
    openssl(`req -x509 -newkey rsa:2048 -keyout ca.key -out ca.crt -days 2 -nodes -subj "/CN=TestCA"`, dir);
    openssl(
      `req -newkey rsa:2048 -keyout server.key -out server.csr -nodes -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"`,
      dir,
    );
    fs.writeFileSync(path.join(dir, "san.cnf"), "subjectAltName=DNS:localhost,IP:127.0.0.1\n");
    openssl(
      `x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out server.crt -days 2 -extfile san.cnf`,
      dir,
    );
    // A second, unrelated CA (the "wrong" trust root).
    openssl(`req -x509 -newkey rsa:2048 -keyout wrong-ca.key -out wrong-ca.crt -days 2 -nodes -subj "/CN=WrongCA"`, dir);
    // A server cert for a DIFFERENT name, signed by the right CA
    // (hostname verification must reject it for 127.0.0.1).
    openssl(
      `req -newkey rsa:2048 -keyout mismatch.key -out mismatch.csr -nodes -subj "/CN=other.invalid"`,
      dir,
    );
    fs.writeFileSync(path.join(dir, "mismatch.cnf"), "subjectAltName=DNS:other.invalid\n");
    openssl(
      `x509 -req -in mismatch.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out mismatch.crt -days 2 -extfile mismatch.cnf`,
      dir,
    );
    caCert = fs.readFileSync(path.join(dir, "ca.crt"), "utf8");
    wrongCaCert = fs.readFileSync(path.join(dir, "wrong-ca.crt"), "utf8");
    serverKey = fs.readFileSync(path.join(dir, "server.key"), "utf8");
    serverCert = fs.readFileSync(path.join(dir, "server.crt"), "utf8");
    const mismatchKey = fs.readFileSync(path.join(dir, "mismatch.key"), "utf8");
    mismatchedCert = fs.readFileSync(path.join(dir, "mismatch.crt"), "utf8");
    fake = new FakeTlsPostgres(serverKey, serverCert);
    await fake.listen();
    fakeMismatch = new FakeTlsPostgres(mismatchKey, mismatchedCert);
    await fakeMismatch.listen();
  });

  afterAll(async () => {
    await fake?.close().catch(() => undefined);
    await fakeMismatch?.close().catch(() => undefined);
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  async function queryError(pool: ReturnType<typeof createPgPool>): Promise<Error> {
    pool.on("error", () => undefined);
    try {
      await pool.query("SELECT 1");
      throw new Error("query unexpectedly succeeded against the fake server");
    } catch (err) {
      return err as Error;
    } finally {
      await pool.end().catch(() => undefined);
    }
  }

  it("strips sslmode from the connection string and verifies by default", async () => {
    const pool = createPgPool(
      "postgresql://user:pass@127.0.0.1:5432/db?sslmode=require&channel_binding=require",
    );
    try {
      const opts = pool.options as unknown as {
        connectionString?: string;
        ssl?: { rejectUnauthorized?: boolean };
      };
      expect(opts.connectionString ?? "").not.toContain("sslmode");
      expect(opts.connectionString ?? "").not.toContain("channel_binding");
      expect(opts.ssl?.rejectUnauthorized).toBe(true);
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  it("PG_SSL_VERIFY=0 is the explicit escape hatch (insecure, opt-in only)", async () => {
    const prev = process.env.PG_SSL_VERIFY;
    process.env.PG_SSL_VERIFY = "0";
    try {
      const pool = createPgPool("postgresql://user:pass@127.0.0.1:5432/db");
      try {
        const opts = pool.options as unknown as { ssl?: { rejectUnauthorized?: boolean } };
        expect(opts.ssl?.rejectUnauthorized).toBe(false);
      } finally {
        await pool.end().catch(() => undefined);
      }
    } finally {
      if (prev === undefined) delete process.env.PG_SSL_VERIFY;
      else process.env.PG_SSL_VERIFY = prev;
    }
  });

  it("a cert signed by the trusted test CA passes verification (fails later, at the Postgres protocol)", async () => {
    const pool = createPgPool(`postgresql://user:pass@127.0.0.1:${fake.port}/db`, {
      ssl: { ca: caCert },
    });
    const err = await queryError(pool);
    // TLS verification passed, so the failure must NOT be a
    // certificate error — it is the fake server closing after the
    // handshake (no Postgres startup reply).
    expect(err.message).not.toMatch(/certificate|self-signed|UNABLE_TO_VERIFY|altname/i);
  });

  it("a cert signed by a DIFFERENT CA is rejected (verification is enforced, not skipped)", async () => {
    const pool = createPgPool(`postgresql://user:pass@127.0.0.1:${fake.port}/db`, {
      ssl: { ca: wrongCaCert },
    });
    const err = await queryError(pool);
    expect(err.message).toMatch(/certificate|self-signed|UNABLE_TO_VERIFY/i);
  });

  it("a cert for the wrong hostname is rejected (verify-full: chain AND name)", async () => {
    const pool = createPgPool(`postgresql://user:pass@127.0.0.1:${fakeMismatch.port}/db`, {
      ssl: { ca: caCert },
    });
    const err = await queryError(pool);
    expect(err.message).toMatch(/certificate|altname|hostname/i);
  });
});
