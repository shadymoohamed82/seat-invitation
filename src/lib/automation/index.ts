/** Event-driven automation barrel — domain events/outbox, deterministic rules, approval-gated runs, retries, audit. Flag AGENT_AUTOMATION, off by default. No routes, no domain wiring, no sending: see docs/agent-automation-events.md. */
export * from "./agent-events-types";
export * from "./agent-events-catalog";
export * from "./agent-events-rules";
export * from "./agent-events-store";
export * from "./agent-events-engine";
