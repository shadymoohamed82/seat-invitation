/** Event-driven automation barrel — domain events/outbox (memory + durable DB store, migration 045), deterministic rules, approval-gated runs, rule-gated emit, worker sweep, action port inbox (049), organizer service, retries/dead-letter/recovery, audit. Flag AGENT_AUTOMATION on by default (explicit off rolls back). Server-only: the durable store, emit, port and worker import the database. No automatic sending, ever; webhook delivery only for an exact body a human approved (src/lib/webhooks): see docs/agent-automation-events.md. */
export * from "./agent-events-types";
export * from "./agent-events-catalog";
export * from "./agent-events-rules";
export * from "./agent-events-store";
export * from "./agent-events-store-db";
export * from "./agent-events-engine";
export * from "./agent-events-emit";
export * from "./agent-events-domain";
export * from "./agent-events-worker";
export * from "./automation-port";
export * from "./automation-service";
export * from "./reminder-defaults";
