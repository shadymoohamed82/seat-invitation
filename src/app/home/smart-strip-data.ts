/**
 * Smart-strip data loader (extracted from home/page.tsx, CI360
 * file-size ratchet): ONE ranked next-best-action from intelligence
 * that already exists — pending agent proposals, the existing
 * quality + readiness checks for the nearest event, and the home's
 * "needs you" rows. Owner-scoped reads only (tenant = session
 * account), nothing created/sent/applied by a page view, and any
 * failure degrades to needs-only rather than breaking home.
 */
import { agentToolsEnabled } from "@/lib/agent-registry";
import { listPendingAgentApprovals } from "@/lib/agent-approvals";
import { readOwnedEventChecks } from "@/lib/agent-checks";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";
import type { Lang } from "@/lib/i18n-core";
import {
  smartSuggestions,
  type SmartNeed,
  type SmartSignals,
  type SmartSuggestion,
} from "./smart-strip-view";

export interface SmartNearestEvent {
  id: string;
  name: string;
  date: string;
  venueId: string | null;
  counts?: { invited: number; confirmed: number } | null;
}

export async function loadSmartSuggestions(
  accountId: string,
  lang: Lang,
  nearest: SmartNearestEvent | null,
  needs: SmartNeed[],
): Promise<SmartSuggestion[]> {
  let signals: SmartSignals = {
    pendingProposals: 0,
    pendingEventName: null,
    nearest: nearest
      ? {
          id: nearest.id,
          name: nearest.name,
          daysUntil: calendarDaysUntil(nearest.date),
          invited: nearest.counts?.invited ?? null,
          confirmed: nearest.counts?.confirmed ?? null,
          hasVenue: nearest.venueId !== null,
        }
      : null,
    checks: null,
    needs,
  };
  if (agentToolsEnabled()) {
    try {
      const [pending, checks] = await Promise.all([
        listPendingAgentApprovals(accountId),
        nearest
          ? readOwnedEventChecks(accountId, nearest.id)
          : Promise.resolve(null),
      ]);
      const first = pending.find((x) => !x.expired) ?? pending[0];
      signals = {
        ...signals,
        pendingProposals: pending.length,
        pendingEventName:
          first && first.summary.kind !== "unknown"
            ? first.summary.eventName
            : null,
        checks: checks
          ? {
              verdict: checks.readiness.verdict,
              blocks: checks.readiness.summary.blocks,
              warnings: checks.readiness.summary.warnings,
              qualityIssues: checks.quality.issues.length,
              qualityParties: checks.quality.summary.partiesNeedingReview,
            }
          : null,
      };
    } catch {
      // Checks unavailable: the strip still ranks the needs rows.
    }
  }
  return smartSuggestions(lang, signals);
}
