# MCP server — preparation, not exposure

Status: **read manifest + draft-creation/proposal write contracts +
pure protocol handler + OAuth resource-server contract only**. There is no MCP endpoint, no transport, no
published metadata document, and no tool execution in the product
today — including the create tool below, which is not advertised in
`tools/list` and whose `tools/call` is refused like every other. Nothing in this slice is reachable by an external agent, and
no existing credential (account session cookie, host secret, door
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
| OAuth contract | `src/lib/mcp/oauth.ts` | Pure OAuth 2.1 resource-server prep: RFC 9728 metadata builder, `WWW-Authenticate` challenge, Bearer parsing, non-OAuth credential-carrier rejection, token-claims binding. Exposure gate OFF; nothing served. |
| Proposal tools | `src/lib/mcp/proposal-tools.ts` | Unadvertised proposal write contracts (design/venue/seating): strict shared-contract validation + idempotency key; `tools/call` refused like every other tool. |
| Create draft | `src/lib/mcp/create-invitation.ts` | The one write tool contract, `create_invitation_draft`: strict validation, persona-true defaults, mapping onto the AI-creation proposal shape, idempotency replay/conflict semantics. Separate write manifest; never in the read manifest. |
| CLI | `scripts/mcp-manifest.ts` | `npx tsx scripts/mcp-manifest.ts [--check] [--out file]`. Build-time only; starts nothing. |
| Tests | `tests/mcp-manifest.test.ts`, `tests/mcp-protocol.test.ts`, `tests/mcp-oauth.test.ts`, `tests/mcp-create-invitation.test.ts` | Pin the allowlist, the rejection gates, the OAuth contract, the draft contract, and the refusal. |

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

## OAuth 2.1 preparation (contract, not exposure)

`src/lib/mcp/oauth.ts` fixes the authorization shape before any
transport exists, following the MCP authorization model: the MCP
server is an OAuth 2.1 **resource server** — it validates access
tokens issued elsewhere and never issues them.

- **Protected Resource Metadata (RFC 9728).**
  `buildMcpProtectedResourceMetadata` produces the document a future
  transport would serve at
  `/.well-known/oauth-protected-resource/mcp` (RFC 9728 section 3.1
  path insertion): `resource` is the canonical
  `<site origin>/mcp` URI (also the token audience),
  `authorization_servers` names the issuer(s), `scopes_supported`
  is exactly `["seat:read"]` unless the write surface is explicitly
  opted in (then `["seat:read", "seat:create"]`), and
  `bearer_methods_supported` is
  `["header"]` — a token in a query string or form body is never
  accepted. The document is **not published today**: there is no
  well-known route, because no authorization server has been chosen
  and metadata naming an invented issuer would send clients to a
  fiction. The builder therefore has no defaults and throws without
  an explicit resource and at least one issuer; non-canonical,
  plain-http (off loopback), userinfo-, query-, or fragment-carrying
  identifiers all throw.
- **Challenge.** `buildMcpWwwAuthenticateChallenge` formats the
  `401`/`403` `WWW-Authenticate: Bearer resource_metadata="...",
  scope="seat:read"` header (plus `error="invalid_token"` or
  `error="insufficient_scope"`). Only fixed strings and the validated
  metadata URL reach the header. `seat:write` and `offline_access`
  are refused as scopes; the only scopes in the contract are
  `seat:read` and (draft creation, below) `seat:create`.
- **Credential types never accepted.** `parseMcpBearerToken` accepts
  only the `Bearer` scheme in RFC 6750 b64token shape.
  `inspectMcpCredentialCarriers` rejects this product's other
  credential carriers by name — session cookie, `x-door-credential`,
  `x-door-pin`, `x-host-secret`, `x-guest-token`, `x-csrf-token`,
  `x-api-key` headers, and `host`/`pin`/`token`/`access_token`-style
  query parameters — returning carrier names only, never values.
  Passing the carrier check grants nothing.
- **Claims binding.** `validateMcpAccessTokenClaims` checks decoded
  claims against this resource: issuer on the allowlist, `aud`
  exactly the resource URI (RFC 8707 audience binding), live `exp`,
  a `sub` to bind the organizer account to (tenant isolation starts
  here), and the exact `seat:read` scope — no wildcards, no prefix
  matches. It assumes a future layer has already verified the token
  signature against the issuer's JWKS; claims alone authenticate
  nobody, and signature verification is **not** implemented.
- **Gate.** `MCP_OAUTH_EXPOSURE_ENABLED` is `false`, test-pinned.
  It is a named OFF state, not a switch: flipping it enables
  nothing without the slices below, and `tools/call` stays refused
  for every tool regardless.

## Create an invitation from an external agent (draft-first, gated)

Shady's ask: people create their invitation directly from ChatGPT
or any agent, safely. The prepared shape is one write tool,
`create_invitation_draft` (`src/lib/mcp/create-invitation.ts`),
designed so the strongest thing an external agent can ever cause
is an **unpublished draft in the organizer's own account**. The
write manifest also carries three proposal mirrors
(`propose_invitation_design`, `propose_venue_layout`,
`propose_seating_plan`; `src/lib/mcp/proposal-tools.ts`) of the
agent-runtime proposal tools — same shared input contracts,
`seat:create`, idempotency key required, strongest outcome a
pending proposal awaiting the organizer's approval; no apply,
publish or send field exists. `tools/call` refuses all four
write tools today. The
organizer opens it, adjusts anything, and publishes it themselves
— that review is the human approval. There is no publish, send,
invite-guests, or guest-data field in the input or output schema,
so those actions cannot even be expressed. No automatic sending,
ever, holds structurally here, not by policy text.

Contract points, all test-pinned:

- **Separate write manifest.** `buildMcpWriteManifest()` is a
  different object from the read manifest; `assertMcpManifestsSeparated`
  throws if they mix. The read builder's proof (GET-only,
  `readOnlyHint: true` on every tool) is not diluted, and
  `tools/list` still advertises only the 9 read tools. A
  `tools/call` naming the create tool validates arguments, then
  refuses `MCP_EXECUTION_NOT_ENABLED` with `scope: "seat:create"`,
  `draftOnly: true`.
- **Honest annotations.** `readOnlyHint: false`,
  `destructiveHint: false` (additive draft only),
  `idempotentHint: true` (earned by the required idempotency
  key), `openWorldHint: false`. Annotations are hints clients
  must treat as untrusted; the guarantees are the schema and the
  executor rules, not the hints. ChatGPT's directory requires
  `readOnlyHint`/`destructiveHint`/`openWorldHint` set explicitly
  on every tool — satisfied here and on the read tools.
- **Scope `seat:create`, distinct from `seat:read`.** Read consent
  never implies creation. The metadata builder advertises
  `seat:create` only when a caller explicitly opts the write
  surface in (`includeCreateScope`), the challenge can name it,
  and claims validation takes a `requiredScope` — a `seat:read`
  token is refused for creation. `seat:write`/`offline_access`
  remain refused names.
- **Tenant = token subject only.** No account/owner/subject
  argument exists; strict validation refuses one (and any
  credential-shaped key: token, pin, secret, cookie, …), unknown
  keys, unknown modules, oversized strings, impossible/past/
  >5-year dates, and out-of-range guest counts.
- **Persona-true defaults.** Occasion presets mirror
  `EVENT_TYPE_PRESETS` (pinned together by test): a wedding is
  invitation + RSVP on one general link, no hall/meals/QR forced;
  annual dinner keeps its flagship defaults. `modules`
  (`hall`/`seating`/`meals`/`qr`) are independent opt-ins — hall
  view + QR without seating or meals is a first-class combination.
  An explicit hall/seating opt-in requires `hallId` (from
  `list_halls`); free-text `venueText` is display text, never a
  hall identity, and an unhonourable opt-in is refused rather
  than silently dropped. A defaulted hall with no `hallId` (annual
  dinner) becomes a named assumption for the organizer's review.
- **Reuse, not duplication.** The mapped draft is the existing
  AI-creation proposal shape (`AiCreateProposal`) minus its
  server-minted idempotency key, plus draft-only facts
  (`status: "draft"`, language, modules, plain-language
  assumptions, `agentMayPublish: false`, `agentMaySend: false`).
  Business rules stay with the AI-create flow and the creation
  orchestration; the executor wiring is a flip step below.
- **Two idempotency keys, never confused.** The MCP key is
  client-generated, required, scoped to (subject, tool): replay
  with identical arguments returns the same draft, reuse with
  different arguments is a conflict. The internal
  `ai_create_keys` key stays server-minted at execution and is
  never accepted from or returned to an external agent. The
  in-memory store here is a reference for the semantics; the
  durable table (`UNIQUE(subject, tool, key)`, written in the
  draft's transaction — the agent-store precedent) is owed at
  flip time.
- **Structured output prepared.** `outputSchema` (status, draftId,
  replayed, summary, assumptions) is declared so a future
  executor returns `structuredContent` plus a text rendering, per
  current MCP practice. It carries no guest data and no secret
  links; the organizer reaches the draft through their account.

### ChatGPT readiness checklist

What a ChatGPT app/connector needs, against what exists:

| Requirement | State |
| --- | --- |
| Remote HTTPS MCP endpoint, Streamable HTTP, stable `/mcp` URL | **Not done** — no transport, no route (gated below). |
| OAuth 2.1 per MCP authorization spec: RFC 9728 protected-resource metadata, `WWW-Authenticate` challenge, PKCE S256, RFC 8707 `resource` echoed into token `aud` | Contract built and tested (metadata builder, challenge, audience binding); **not published**, no authorization server chosen, no JWKS signature verification. |
| Client registration (Client ID Metadata Documents preferred; DCR / pre-registered also supported by ChatGPT) | **Not done** — belongs to the authorization-server decision. |
| Tool metadata: verb-based names, descriptions matching behaviour, explicit `readOnlyHint`/`destructiveHint`/`openWorldHint` | Done in contract for read + create tools; descriptions curated, no credential mechanics. |
| Write-action confirmation UX | ChatGPT asks confirmation for write actions by default; our draft-only semantics are the second, structural layer — even a confirmed call only creates a reviewable draft. |
| Domain verification, verified publisher, privacy policy URL, app/plugin review with positive/negative test cases | **Not done** — needs the live endpoint, a public privacy page, and Shady's publisher identity; review test cases can be drawn from the test suite. |
| Rate limits, audit (tool + account + argument hash, never values), no tokens in logs | **Not done** — transport/executor slice; fingerprint helper exists for hash-only audit. |

Honest accounting of the research: MCP annotations/elicitation/
structured content, the OAuth 2.1 + RFC 9728/8707 flow, and
ChatGPT's metadata/confirmation expectations transfer directly and
shaped this contract. Elicitation (server asking the user for
missing fields mid-call) is **not** implemented — the tool
description tells the model to ask first, and validation errors
name what's missing; elicitation is a transport-era refinement,
not a prerequisite. Nothing here invents an issuer, endpoint, or
review status.

Sources (checked 2026-12-17): MCP specification and authorization
model — https://mcp.tc/blog/mcp-authorization-in-practice ,
https://aiengineeringreview.com/articles/mcp-authorization-explained ,
https://mojoauth.com/blog/how-mcp-authorization-actually-works-oauth-2-1-resource-servers-and-resource-indicators ;
tool annotations/structured content —
https://mcp-codex.com/articles/mcp-structured-outputs-tool-annotations-guide ,
https://pournasserian.com/writing/mcp-2026-tool-definitions ;
ChatGPT Apps SDK / plugin authentication and submission —
https://developers.openai.com/plugins/build/auth?ref=hackernoon.com ,
https://hatchable.com/articles/host-an-mcp-server-for-chatgpt-apps ,
https://www.agno.com/kb/guide/publish-your-agent-to-the-chatgpt-directory .


## What must exist before a real server ships

In order, each its own reviewed slice:

1. **Authorization server decision + signature verification.** The
   resource-server contract above is ready, but Seat Invitation
   accounts are cookie sessions today, so choosing who issues tokens
   (own authorization server vs. provider) is still a deliberate,
   unmade choice. That slice must also add JWKS signature
   verification, publish the RFC 9728 document at the well-known
   route, and map token `sub` to the organizer account. Session
   cookies, host secrets, and door credentials are **not**
   acceptable substitutes and must never be accepted by the transport.
2. **Account-bound executor.** Calls run as the token's account
   through the service layer (tenant isolation identical to the web
   app), never by replaying HTTP with a forged cookie or secret.
   CSRF does not apply to bearer-authenticated service calls; it must
   not be simulated. For `create_invitation_draft` this slice also
   owes: `sub` → account mapping enforced before planning, the
   durable idempotency table (same transaction as the draft row),
   minting the internal AI-create key server-side, landing the
   result as an unpublished draft the organizer reviews (never
   published/sent by the executor), per-account rate limits at
   least as strict as the AI-create route's, and hash-only audit.
   OpenAPI entries for the MCP surface are owed in this slice too
   (the generator is untouched until then).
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
npx vitest run tests/mcp-manifest.test.ts tests/mcp-protocol.test.ts tests/mcp-oauth.test.ts tests/mcp-create-invitation.test.ts
```
