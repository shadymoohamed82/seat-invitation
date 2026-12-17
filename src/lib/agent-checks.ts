/**
 * Owner-session guest-quality + readiness read (AGENT_TOOLS
 * deterministic core on by default; the route answers 404 while
 * explicitly off, like its analytics sibling).
 *
 * This is the organizer reading checks on their own event, not
 * an agent execution: no task, approval or audit row is created
 * for a page view, and nothing is sent, merged or changed. It
 * runs the exact registered handlers behind the guests.quality
 * and ops.readiness tools under the session tenant, so the
 * ownership re-check (foreign and missing events throw
 * identically as not found) and the counts-only minimisation
 * exist exactly once — no parallel computation lives here.
 *
 * Both reports are kinds + counts + human action ids; the
 * surface re-words every line through its own EN/AR copy, so
 * no English agent-facing text reaches the Arabic page.
 * Server-only: the tool module imports the database.
 */
import { agentToolsEnabled } from "./agent-registry";
import { createDefaultAgentRegistry } from "./agent-tools";
import { AgentError, type AgentTenantContext } from "./agent-types";
import type { GuestQualityReport } from "./agent-guest-quality";
import type { ReadinessReport } from "./agent-readiness";

export interface OwnerEventChecks {
  eventId: string;
  quality: GuestQualityReport;
  readiness: ReadinessReport;
}

export async function readOwnedEventChecks(
  accountId: string,
  eventId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<OwnerEventChecks> {
  if (!agentToolsEnabled(env)) {
    throw new AgentError("AGENT_DISABLED", "agent tools are off");
  }
  if (!accountId) {
    throw new AgentError("TENANT_REQUIRED", "account is required");
  }
  const registry = createDefaultAgentRegistry();
  const ctx: AgentTenantContext = {
    tenantId: accountId, eventId,
    actorId: accountId, actorKind: "human",
  };
  const qualityTool = registry.get("guests.quality");
  const readinessTool = registry.get("ops.readiness");
  if (!qualityTool || !readinessTool) {
    // Catalog/registry drift is pinned by tests; fail closed.
    throw new AgentError("TOOL_NOT_FOUND", "checks unavailable");
  }
  const [quality, readiness] = await Promise.all([
    qualityTool.handler(ctx, { eventId }) as Promise<
      { eventId: string } & GuestQualityReport>,
    readinessTool.handler(ctx, { eventId }) as Promise<
      { eventId: string } & ReadinessReport>,
  ]);
  const { eventId: _q, ...qualityReport } = quality;
  const { eventId: _r, ...readinessReport } = readiness;
  return { eventId, quality: qualityReport, readiness: readinessReport };
}
