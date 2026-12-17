# Agent model costs — build our own, cheapest first

Checked 2026-12-17. Decision: **our own deterministic brain
first** (`src/lib/agent-brain.ts`) — structured organizer
intents map to allowlisted tool proposals with zero model cost,
EN/AR. A model is only a fallback for unmatched text, can only
propose from the same allowlist, and never executes: runtime +
human approval + business rules stay final. No guest PII in
prompts (ids/counts only).

## Prices (USD per 1M input/output tokens)

| Model | Input | Output | Free tier |
|---|---|---|---|
| Gemini 2.5 Flash-Lite | 0.10 | 0.40 | yes |
| Gemini 3.1 Flash-Lite | 0.25 | 1.50 | yes |
| Gemini 3.5 Flash-Lite (current `GEMINI_MODEL`) | 0.30 | 2.50 | yes |
| GPT-6 Luna / Claude Haiku 5.5 | 0.10 | 0.50 | no |
| Qwen3.7-Flash | 0.03 | 0.13 | varies |

Sources checked 2026-12-17: provider pricing summaries at
botsdothat.com/ai-pricing, claw.mobile/best-ai-api-providers,
dodopayments.com/blogs/gemini-api-billing-model. Free-tier
limits are per project (not per key), reset midnight Pacific,
and Google may use free-tier content to improve products —
so free tier carries no guest data, ever; our prompts carry
none by construction.

Why stay on Gemini Flash-Lite: key already set, free tier,
Arabic quality proven in product, zero new dependency/account.
Cheaper list prices elsewhere would add a provider, billing
and data review for fractions of a cent per proposal
(~2k in / 200 out ≈ $0.001 on 3.5 Flash-Lite paid, $0 free).

## Activation conditions (enforced in `agentActivation`)

Activation round 2026-12-17 split the core from the model:
the deterministic core is ON by default; the model path is not.

1. `AGENT_TOOLS` unset/`on` = deterministic core on; explicit
   `off` is the rollback; typo reads off (named ignored).
2. `AGENT_DAILY_BUDGET_USD` defaults to 1; if set, > 0 and ≤ 5
   (hard ceiling). NOTE: the cap is an activation check, not yet
   spend-enforced — one reason the model stays off.
3. `AGENT_MODEL=on` additionally requires
   `AGENT_ACTIVATION_ACK=approvals-budget-audit-reviewed` (set
   only after approvals UI, budget cap and audit review) AND
   `GEMINI_API_KEY`; model off = deterministic brain only.
   There is also no wired model call yet — `AGENT_MODEL` gates
   nothing in the brain today, so default-on would be fake.
4. Who approves: account owner only, never the proposer;
   writes/sensitive always human-approved (existing runtime).
5. Retention: audit hashes only; task rows joined account
   erasure (verified in code, activation round).
