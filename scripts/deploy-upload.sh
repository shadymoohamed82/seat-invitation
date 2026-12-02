#!/usr/bin/env bash
# Seat Invitation — direct-upload deploy manifest.
#
# The GitHub deploy route is BLOCKED: `create_deployment` with
# `gitSource` is refused with HTTP 429 ("GitHub API rate limit
# exceeded", Vercel's GitHub fetch). Deploys go by DIRECT FILE UPLOAD:
# each file below is uploaded with the Vercel `upload_file` tool
# (base64 + SHA1), then ONE `create_deployment` with
# `requestBody.files` (each `{file, sha, size}`). Never call
# `create_deployment` with `gitSource`.
#
# Usage:
#   npm run build                      # production build first
#   scripts/deploy-upload.sh [manifest]  # default: /tmp/deploy-manifest.tsv
#
# The script ONLY builds the manifest (path, SHA1, bytes, one file per
# line) and runs the guards — the upload itself goes through the
# Vercel tools, which read this manifest. It exists in the repo so the
# file set is a committed fact, not a /tmp script that a service
# restart can wipe (which is what happened to the v2.5 deploy script).
#
# v2.5 lesson (the Tailwind outage): the deploy script NEVER uploaded
# tailwind.config.ts / postcss.config.js, and the build cache kept
# serving the broken CSS — the live site shipped with NO Tailwind
# utilities at all. This script FAILS unless both files are in the
# manifest. After the deploy, compare the live CSS hashes against the
# local build (see the "verify" step at the end of this file): the
# live `/_next/static/css/*.css` files must be byte-identical to
# `.next/static/css/*.css`.
#
# Excluded, deliberately:
#   package-lock.json — its base64 (~220 KB) exceeds the Linux
#     per-argument limit (128 KB), so Vercel runs `npm install`
#     without it (fresh resolve of the `^` ranges — a documented
#     drift risk vs the tested lockfile).
#   .next/ node_modules/ data/ verify/ docs/ scripts/ tests/ *.md
#     .env* — build output, dependencies, local database,
#     screenshots, reference images, dev tooling, docs, secrets.
set -euo pipefail

MANIFEST="${1:-/tmp/deploy-manifest.tsv}"

cd "$(dirname "$0")/.."

# Guard 1: a production build must exist (the CSS check below reads it).
if [ ! -f .next/BUILD_ID ]; then
  echo "ERROR: no production build — run 'npm run build' first." >&2
  exit 1
fi

# The runtime file set. Keep this list in step with DEPLOY.md §LIVE.
{
  echo "package.json"
  echo "next.config.ts"
  echo "tsconfig.json"
  echo "vercel.json"
  echo "tailwind.config.ts"
  echo "postcss.config.js"
  find public src -type f | sort
} > /tmp/deploy-file-list.txt

# Guard 2 (v2.5): the Tailwind configs MUST be in the set. A deploy
# without them builds "successfully" and serves a site with no
# Tailwind utilities — the failure is silent until a human opens it.
for required in tailwind.config.ts postcss.config.js; do
  if ! grep -qx "$required" /tmp/deploy-file-list.txt; then
    echo "ERROR: $required is missing from the deploy file set — refusing to deploy." >&2
    exit 1
  fi
done

# Guard 3: every listed file exists and is a regular file.
while IFS= read -r f; do
  if [ ! -f "$f" ]; then
    echo "ERROR: listed file does not exist: $f" >&2
    exit 1
  fi
done < /tmp/deploy-file-list.txt

# Manifest: SHA1 + bytes + path, one file per line.
: > "$MANIFEST"
while IFS= read -r f; do
  sha="$(sha1sum "$f" | cut -d' ' -f1)"
  size="$(wc -c < "$f" | tr -d ' ')"
  printf '%s\t%s\t%s\n' "$sha" "$size" "$f" >> "$MANIFEST"
done < /tmp/deploy-file-list.txt

echo "Manifest: $MANIFEST ($(wc -l < "$MANIFEST") files)"
echo "Deploy with the Vercel tools: upload_file for each line, then"
echo "one create_deployment with requestBody.files (never gitSource)."
echo
echo "Verify after deploy (live CSS must match local byte-for-byte):"
for css in .next/static/css/*.css; do
  echo "  $css  sha256=$(sha256sum "$css" | cut -d' ' -f1)"
done
echo "  curl the live /_next/static/css/<name>.css files and compare."
