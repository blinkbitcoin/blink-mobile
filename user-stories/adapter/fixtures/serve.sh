#!/usr/bin/env bash
# Serves Blink's story fixtures (index.mts) to the flows in .maestro/stories, against this
# checkout's local backend (`make backend-up`, docs/local-backend.md): `pnpm stories:fixtures`.
#
# It listens on this checkout's port block, four above the base (Metro +1, the backend +2,
# the web preview +3), so worktrees never clash; give flows the URL it prints:
#   maestro test -e STORY_FIXTURES_URL=http://127.0.0.1:<port> …
# Arguments are passed on: `pnpm stories:fixtures --coverage` also collects E2E coverage.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
eval "$(node "$repo/node_modules/@blinkbitcoin/app-tooling/bin/ports.mjs" --sh --root "$repo")"
# The backend's compose project, named as dev/bin/backend.sh names it.
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-blink-mobile-backend-$APP_PORT_BASE}"
port="${STORY_FIXTURES_PORT:-$((APP_PORT_BASE + 4))}"

exec pnpm --dir "$repo/tools/story-contract" story-contract fixtures \
  --config ../../user-stories/story-contract.config.mts --port "$port" "$@"
