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
eval "$("$repo/node_modules/.bin/ports" --sh --root "$repo")"
# The backend's compose project, named as dev/bin/backend.sh names it.
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-blink-mobile-backend-$APP_PORT_BASE}"
port="${STORY_FIXTURES_PORT:-$((APP_PORT_BASE + 4))}"
# The story proxy, in front of the backend: where a story's network faults take effect for an
# app on an emulator, which is sent to it in place of the backend (dev/bin/connect.sh).
export STORY_PROXY_PORT="${STORY_PROXY_PORT:-$((APP_PORT_BASE + 5))}"

exec pnpm --dir "$repo" exec story-contract fixtures \
  --config user-stories/story-contract.config.mts --port "$port" "$@"
