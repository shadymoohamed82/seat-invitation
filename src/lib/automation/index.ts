/** Event-driven automation barrel — domain events/outbox (memory + durable DB store, migration 045), deterministic rules, approval-gated runs, emit helper, worker contract, retries/dead-letter/recovery, audit. Flag AGENT_AUTOMATION, off by default. Server-only: the durable store, emit and worker import the database. Domain emit points wired flag-off (agent-events-domain); no routes, no sending: see docs/agent-automation-events.md. */
export * from "./agent-events-types";
export * from "./agent-events-catalog";
export * from "./agent-events-rules";
export * from "./agent-events-store";
export * from "./agent-events-store-db";
export * from "./agent-events-engine";
export * from "./agent-events-emit";
export * from "./agent-events-domain";
export * from "./agent-events-worker";
