/**
 * Owner-session analytics read (flag AGENT_TOOLS, off by
 * default; the route answers 404 while off, like its siblings).
 *
 * This is the organizer reading their own event, not an agent
 * execution: no task, approval or audit row is created for a
 * page view, and nothing is sent or changed. It runs the exact
 * computation behind the events.analyze tool
 * (analyzeOwnedEvent), so the ownership re-check and the
 * counts-only minimisation exist once — a foreign or missing
 * event throws identically as not found.
 *
 * The library's English agent-facing risk/suggestion messages
 * are stripped here: the organizer surface re-words every risk
 * from its kind + counts through the dictionary, so the
 * messages never need to leave the server (that is also what
 * keeps the Arabic surface Arabic-only end to end).
 * Server-only: the tool module imports the database.
 */
import { agentToolsEnabled } from "./agent-registry";
import { analyzeOwnedEvent } from "./agent-tools";
import { AgentError } from "./agent-types";
import type {
  AnalyticsRisk, AnalyticsSuggestion, EventAnalytics,
} from "./shared/analytics-intelligence";

export type OwnerEventAnalytics = Omit<
  EventAnalytics, "risks" | "suggestions"
> & {
  eventId: string;
  risks: Omit<AnalyticsRisk, "message">[];
  suggestions: Omit<AnalyticsSuggestion, "message">[];
};

export async function readOwnedEventAnalytics(
  accountId: string,
  eventId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<OwnerEventAnalytics> {
  if (!agentToolsEnabled(env)) {
    throw new AgentError("AGENT_DISABLED", "agent tools are off");
  }
  if (!accountId) {
    throw new AgentError("TENANT_REQUIRED", "account is required");
  }
  const analysis = await analyzeOwnedEvent(accountId, eventId);
  return {
    ...analysis,
    risks: analysis.risks.map(({ message: _message, ...risk }) => risk),
    suggestions: analysis.suggestions.map(
      ({ message: _message, ...suggestion }) => suggestion),
  };
}
