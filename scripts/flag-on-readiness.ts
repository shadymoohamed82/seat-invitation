/**
 * npm run flag-on:readiness — one read-only verdict over EVERY
 * staged flag (design3 slice 3; hardening round 2 slice B added
 * account authority, link lifetime, photo storage, AI phrasing;
 * market flags round added AGENT_TOOLS / AGENT_AUTOMATION /
 * AGENT_MODEL / MCP and set-but-ignored values, from the canonical
 * registry src/lib/shared/flag-registry.ts).
 *
 * Reads DATABASE_URL (Postgres / Neon) or DATABASE_PATH (local
 * SQLite), exactly like the server, plus the flag/provider env
 * names. Writes NOTHING and flips NOTHING: it prints the lock
 * next-stage verdict (backfill reconciliation + DB-counted
 * operator passkeys), the Better Auth provider verdict (codes
 * only, never values), and the team manual-gate line.
 *
 *   npm run flag-on:readiness
 *       Report. Exit 0 always (it is a report, not a gate).
 *   npm run flag-on:readiness -- --check
 *       Exit 1 when no automated flip gate is ready.
 *   --passkey-verified
 *       Coordinator attestation that a real operator passkey
 *       step-up ceremony verified end-to-end. Never pass it
 *       before that is true; enrolment count alone refuses.
 *   --link-lifetime-shadow-reviewed
 *       Coordinator attestation that LINK_LIFETIME_MODE shadow
 *       would-block logs were read and healthy nights did not
 *       would-block. Required before shadow -> enforce.
 *
 * The flips themselves stay Vercel env changes, one stage at
 * a time, per docs/flag-on-final-checklist.md. Rollback of
 * any stage = flag off.
 */
import { closeDb, getDb, rows } from "../src/lib/db";
import { accessLockMode } from "../src/lib/shared/access-mode";
import { authBetterEnabled } from "../src/lib/shared/auth-better-mode";
import { teamWorkspacesEnabled } from "../src/lib/shared/team-mode";
import { accountAuthorityEnabled } from "../src/lib/shared/account-authority-mode";
import { linkLifetimeMode } from "../src/lib/shared/link-lifetime-mode";
import { aiOrgQueryPhrasingEnabled } from "../src/lib/shared/ai-phrasing-mode";
import {
  diagnoseObjectStorageEnv,
  objectStorageConfig,
} from "../src/lib/object-storage";
import {
  buildFlagOnReport,
  evaluateFlipReadiness,
  formatFlagOnReport,
  operatorPasskeyReadiness,
  passkeyGateSatisfied,
  reconcileAccessState,
  type AccessLockMode,
} from "../src/features/access";
import { providerReadiness } from "../src/features/auth";
import { auditFlagEnv, flagState } from "../src/lib/shared/flag-registry";
import { agentActivation } from "../src/lib/agent-brain";

async function main(): Promise<number> {
  try {
    const lockMode = accessLockMode();
    const passkeys = await operatorPasskeyReadiness();
    const attested = process.argv.includes("--passkey-verified");
    const reconciliation = await reconcileAccessState({});
    // Legacy-unowned tail for the account-authority flip: events
    // with no owner account, demo excluded (it stays open explore
    // by named exception). Count only; a failed count is unknown
    // (null), never silently zero.
    let legacyUnownedEvents: number | null = null;
    try {
      const db = await getDb();
      legacyUnownedEvents = rows<{ n: number }>(
        await db.prepare(
          `SELECT COUNT(*) AS n FROM events
           WHERE owner_account_id IS NULL
             AND id != 'demo-meridian-labs-annual-dinner'`,
        ).all(),
      )[0]?.n ?? null;
    } catch {
      legacyUnownedEvents = null;
    }
    // Presence booleans only — no env value reaches the report.
    const present = (name: string) => Boolean(process.env[name]?.trim());
    const photoConfigPresent =
      present("R2_ENDPOINT") && present("R2_BUCKET") &&
      present("R2_ACCESS_KEY_ID") && present("R2_SECRET_ACCESS_KEY");
    const stages: AccessLockMode[] = ["off", "shadow", "enforce-publish", "enforce"];
    const nextStage = stages[stages.indexOf(lockMode) + 1] ?? null;
    const report = buildFlagOnReport({
      lockMode,
      authBetterEnabled: authBetterEnabled(),
      teamWorkspacesEnabled: teamWorkspacesEnabled(),
      providers: providerReadiness(),
      passkeys,
      passkeyCeremonyAttested: attested,
      flip: nextStage
        ? evaluateFlipReadiness({
            currentMode: lockMode,
            target: nextStage,
            passkeyVerified: passkeyGateSatisfied(passkeys, attested),
            reconciliation,
          })
        : null,
      reconciliation,
      accountAuthority: {
        enabled: accountAuthorityEnabled(),
        legacyUnownedEvents,
      },
      linkLifetimeMode: linkLifetimeMode(),
      linkLifetimeShadowReviewed: process.argv.includes(
        "--link-lifetime-shadow-reviewed",
      ),
      photoStorage: {
        flagOn: objectStorageConfig() !== null,
        configPresent: photoConfigPresent,
        // The adapter's own guards are the validity truth; probe
        // with the flag forced on in a COPY of env (read-only).
        configValid:
          objectStorageConfig({ ...process.env, PHOTO_OBJECT_STORAGE: "1" }) !== null,
      },
      aiPhrasing: {
        enabled: aiOrgQueryPhrasingEnabled(),
        providerKeyPresent: present("GEMINI_API_KEY"),
      },
      agent: {
        toolsEnabled: flagState("AGENT_TOOLS") === "engaged",
        automationEnabled: flagState("AGENT_AUTOMATION") === "engaged",
        modelEnabled: flagState("AGENT_MODEL") === "engaged",
        activationReady: agentActivation().ready,
        modelKeyPresent: present("GEMINI_API_KEY"),
      },
      ignoredFlagValues: auditFlagEnv().ignored,
    });
    console.log(formatFlagOnReport(report));
    // Per-variable R2 env diagnosis (codes only, never values):
    // names exactly which var is missing/malformed in the half-on
    // shape instead of one collapsed HALF_CONFIGURED blocker.
    const r2 = diagnoseObjectStorageEnv();
    console.log(
      `  r2 env diagnosis: state=${r2.state}` +
        (r2.issues.length ? ` issues=${r2.issues.join(",")}` : "") +
        " (docs/cloudflare-decision.md)",
    );
    if (process.argv.includes("--check") && !report.anyFlipReady) return 1;
    return 0;
  } finally {
    await closeDb().catch(() => undefined);
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
