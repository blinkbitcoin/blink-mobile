#!/usr/bin/env bash
# Builds the app for a browser and serves it on this checkout's web preview port. Its requests go
# to the story proxy in front of the local backend, which `pnpm stories:fixtures` starts.
# SKIP_BUILD=1 serves the last build.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
eval "$(node "$repo/node_modules/@blinkbitcoin/app-tooling/bin/ports.mjs" --sh --root "$repo")"
export STORY_PROXY_PORT="${STORY_PROXY_PORT:-$((APP_PORT_BASE + 5))}"
[ "${SKIP_BUILD:-}" = 1 ] || node "$repo/web/app.mts" build
exec node "$repo/web/app.mts" serve
