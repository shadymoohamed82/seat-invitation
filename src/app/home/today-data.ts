/**
 * Shape S5 — Today prepared-waiting loader (server-only).
 * Owner-scoped counts only: automation runs/inbox waiting plus
 * assistant proposals waiting. No sweep, no execution, nothing
 * sent or approved by a page view. A disabled source is an
 * honest zero; a failed read returns null (unknown), and Today
 * renders absence rather than a false zero.
 */
import { preparedWaitingCounts } from "@/lib/automation/automation-service";
import { agentToolsEnabled } from "@/lib/agent-registry";
import { listPendingAgentApprovals } from "@/lib/agent-approvals";
import type { PreparedCounts } from "./today-model";

export async function loadPreparedCounts(
  accountId: string,
): Promise<PreparedCounts | null> {
  try {
    const [automation, agentApprovals] = await Promise.all([
      preparedWaitingCounts(accountId),
      agentToolsEnabled()
        ? listPendingAgentApprovals(accountId).then(
            (pending) => pending.filter((p) => !p.expired).length,
          )
        : Promise.resolve(0),
    ]);
    return { ...automation, agentApprovals };
  } catch {
    return null;
  }
}
