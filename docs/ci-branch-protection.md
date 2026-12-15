# CI gates + branch protection for `main`

## What runs on every push / PR (`.github/workflows/ci.yml`)

Independent gates are separate jobs so one failure never hides the
others; every job still fails the workflow on its own (no
`continue-on-error` anywhere):

| Job (status-check name) | Gate |
| --- | --- |
| `typecheck` | `npx tsc --noEmit` |
| `test` | `npm test` (full unit suite) |
| `concurrency` | `npm run test:concurrency` (24 attempts, one winner) |
| `build` | `npm run build` + bundle budget (`check:bundle`) |
| `backup` | backup/restore smoke test on a scratch DB |
| `pg-race` | real-Postgres booking + door races (TLS scratch PG) |
| `openapi` | generator freshness/determinism, Redocly lint+bundle, secret scan, oasdiff breaking-change |
| `screens` | schedule/manual only — deliberately NOT a PR gate (slow, browser; see ci.yml) |

CodeQL runs from `.github/workflows/codeql.yml`; its check name is
`Analyze (javascript-typescript)` (confirm the exact name in the
Actions tab before requiring it — see below).

## Branch protection: exact clicks (repo owner, one time)

The Muse GitHub App has no administration permission, so this cannot
be set by an agent; it is a two-minute owner action:

1. GitHub repo → **Settings → Branches → Add branch protection rule**
   (or Settings → Rules → Rulesets → New ruleset targeting `main`).
2. Branch name pattern: `main`.
3. Enable **Require status checks to pass before merging**, and add:
   `typecheck`, `test`, `concurrency`, `build`, `backup`, `pg-race`,
   `openapi`, and the CodeQL check (`Analyze (javascript-typescript)`).
   Do NOT require `screens` (schedule-only; requiring it would block
   every merge forever).
4. Enable **Require branches to be up to date before merging** only
   if PRs become the normal path; with direct snapshot pushes to
   `main` it changes nothing.
5. Recommended with it: **Block force pushes** and **Restrict
   deletions** for `main`.
6. Note the honest limit: with direct pushes to `main` (today's
   snapshot-push flow), required status checks gate *merges*, not
   direct pushes. They still make a red head visible and block PR
   merges; to make red code unable to land at all, pushes must go
   through PRs, or enable "Do not allow bypassing the above
   settings" + restrict who can push — decide that as a workflow
   change, not silently.

## Workflow-file changes

Agents cannot push `.github/workflows/*` (the GitHub App lacks the
Workflows permission). Upload the file in the GitHub web UI
(Add file → Upload files) or edit it in place and paste the whole
file. Never paste YAML through phone chat — indentation flattens.
