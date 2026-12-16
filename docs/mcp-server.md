# MCP server — preparation, not exposure

Status: **manifest + pure protocol handler only.** There is no MCP
endpoint, no transport, and no tool execution in the product today.
Nothing in this slice is reachable by an external agent, and no
existing credential (account session cookie, host secret, door
credential/PIN, guest token) is accepted anywhere in it.

The point of preparing now: when Seat Invitation offers agents a
read-only window into an organizer's own data, the tool list must
already be provably safe — derived from the API contract, gated by an
allowlist, and impossible to widen by accident.

## What exists

| Piece | Path | Role |
| --- | --- | --- |
| Registry | `src/lib/mcp/registry.ts` | The deny-by-default allowlist: 9 OpenAPI operations, each with curated description, auth class, allowed parameters, and a written safety rationale. |
| Manifest builder | `src/lib/mcp/manifest.ts` | Turns `docs/openapi.json` + the registry into MCP tool descriptors; throws on any unsafe drift. Also validates tool-call arguments. |
| Protocol handler | `src/lib/mcp/protocol.ts` | Pure JSON-RPC: `server/discover`, `initialize`, `ping`, `tools/list`. Every `tools/call` is refused (`MCP_EXECUTION_NOT_ENABLED`). |
| CLI | `scripts/mcp-manifest.ts` | `npx tsx scripts/mcp-manifest.ts [--check] [--out file]`. Build-time only; starts nothing. |
| Tests | `tests/mcp-manifest.test.ts`, `tests/mcp-protocol.test.ts` | Pin the allowlist, the rejection gates, and the refusal. |

No new dependency: the builder and handler are plain TypeScript over
the committed OpenAPI document, in line with the no-paid-services,
free-tier rule. An official MCP SDK is a decision for the transport
slice, not a prerequisite for a safe manifest.

## The tool list (all read-only)

Public: `get_health`, `get_public_event`.
Account (future OAuth scope `seat:read`): `list_events`, `list_halls`,
`get_hall`, `check_hall_conflicts`, `list_templates`, `get_template`,
`get_organizer_profile`.

Every tool advertises `readOnlyHint: true`, `destructiveHint: false`,
`idempotentHint: true`, `openWorldHint: false`. Annotations are hints
clients must treat as untrusted — the real guarantee is structural:
the builder only accepts GET operations with no request body, so a
mutation cannot be described by this manifest at all.

## Safety gates (fail-closed, tested)

1. **Allowlist, not method filter.** A GET can still export guest PII
   (`exportGuestsCsv`), list approvals, or dump an audit trail. Only
   registry entries become tools; everything else is invisible.
2. **No credential schemes.** An operation whose security names a host
   secret, door credential/PIN, or anything outside the account
   session (plus its CSRF companion) rejects the whole build — even
   as one alternative among several.
3. **No credential arguments.** `host`, `pin`, `token`, `secret`,
   `password`, `authorization`, `cookie`, and friends can never become
   tool parameters, and a path carrying `{token}` rejects outright.
   An MCP client must never be handed a bearer secret to replay.
4. **Parameter allowlist per tool.** Unnamed parameters are omitted
   from the input schema (safe drift). Example: `list_templates`
   drops `eventId`, because that parameter switches the operation
   into a host-access proof path an agent must not drive.
5. **Curated descriptions.** Model-facing text is written in the
   registry, never copied from spec prose that explains credential
   mechanics. Schema examples/defaults are stripped for the same
   reason.
6. **Argument validation.** Unknown keys (credentials included),
   missing required keys, and wrong types reject before any future
   executor sees them; strings are length-capped.
7. **Execution refused.** `tools/call` validates, then always errors
   `MCP_EXECUTION_NOT_ENABLED`. Discovery can never become data
   access by wiring a transport to this handler alone.

Deliberately excluded, with reasons recorded in the registry header:
`getEvent` (tiered payload can include the full guest list — needs a
field-level projection first), approvals/export/audit (guest PII and
history), door/invite/session/helper surfaces (credential-bearing),
seating suggestions/rules/keep-apart (they name guests), and every
mutation.

## What must exist before a real server ships

In order, each its own reviewed slice:

1. **Authorization server decision.** MCP over HTTP is an OAuth 2.1
   resource server: it validates bearer tokens issued elsewhere and
   never issues them. Seat Invitation accounts are cookie sessions
   today, so this needs a deliberate choice (own authorization server
   vs. provider), Protected Resource Metadata (RFC 9728) discovery,
   audience binding to the MCP resource, and the `seat:read` scope.
   Session cookies, host secrets, and door credentials are **not**
   acceptable substitutes and must never be accepted by the transport.
2. **Account-bound executor.** Calls run as the token's account
   through the service layer (tenant isolation identical to the web
   app), never by replaying HTTP with a forged cookie or secret.
   CSRF does not apply to bearer-authenticated service calls; it must
   not be simulated.
3. **Transport.** Streamable HTTP behind the auth layer, with rate
   limits at least as strict as the API's, request-size caps, and
   audit logging of tool name + account (never argument values that
   could carry personal data).
4. **Projection review per tool.** Re-check each response shape for
   guest PII before enabling it; `getEvent`-class tools only after a
   redacted projection exists and is tested.
5. **Flag + operating requirements.** Like every other capability:
   off by default, no flag flip before its operating requirements
   (auth, limits, audit, docs) are complete and verified.

Protocol note: the handler answers both the stateless
`server/discover` style (2026-07-28) and the legacy `initialize`
handshake (2025-11-25 and earlier), and `tools/list` carries
`ttlMs`/`cacheScope: private` cache hints. Deterministic tool order
(registry order) keeps client caches stable.

## Verifying

```sh
npx tsx scripts/mcp-manifest.ts --check
npx vitest run tests/mcp-manifest.test.ts tests/mcp-protocol.test.ts
```
