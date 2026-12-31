#!/usr/bin/env bash
# Plays the user stories against this checkout's own backend and fixtures, wherever its ports
# are: `pnpm stories:jest`, `pnpm stories:browser` and `pnpm stories:emulator`. The backend
# (`make backend-up`) and the fixtures (`pnpm stories:fixtures`) must be running, and for the
# browser the app too (`pnpm stories:browser:serve`). docs/user-story-tests.md.
#
# Usage: dev/bin/stories.sh jest|browser|emulator [options of story-contract run]
#   dev/bin/stories.sh jest --id send-051 --phone ios
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

args=(run --config user-stories/story-contract.config.mts)
case "${1:-}" in
  jest)
    args+=(--jest)
    # Only here is the Breez library the real one, on its test network, which takes a key.
    if [ -z "${BREEZ_API_KEY:-}" ]; then
      args+=(--without credentials:breez)
      echo "Warning: BREEZ_API_KEY is not provided, so the stories that play the real Breez library are skipped" >&2
    fi
    ;;
  browser) args+=(--web) ;;
  emulator) ;;
  *)
    sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
shift

eval "$("$repo/node_modules/.bin/ports" --sh --root "$repo")"
export STORY_BACKEND_PORT="${STORY_BACKEND_PORT:-$MOCK_API_PORT}"
export STORY_FIXTURES_URL="${STORY_FIXTURES_URL:-http://127.0.0.1:$((APP_PORT_BASE + 4))}"
exec pnpm --dir "$repo" exec story-contract "${args[@]}" "$@"
