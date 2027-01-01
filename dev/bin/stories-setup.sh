#!/usr/bin/env bash
# Starts what the user stories need on a CI machine, and returns once all of it answers:
# shared-workflows' test-stories.yml runs it as its `setup-script` (.github/workflows/ci.yml).
# The local backend, the fixture service that fills it, and for the stories in a browser
# (STORIES_ADAPTER) the app itself, built and served. The machine is thrown away after the
# run, so nothing here is stopped again but the backend (stories-teardown.sh). On a developer's
# computer each is a command of its own: docs/user-story-tests.md.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
eval "$("$repo/node_modules/.bin/ports" --sh --root "$repo")"
logs="${WORKFLOWS_OUT:?the folder the run keeps its results in}/forensics"
mkdir -p "$logs"

export STORY_PROXY_PORT="${STORY_PROXY_PORT:-$((APP_PORT_BASE + 5))}"
if [ -z "${STORIES_ADAPTER:-}" ]; then
  # The app on an emulator asks the backend's own port and cannot be told another, so there the
  # story proxy, which applies a story's network faults, takes that port, and the backend the
  # proxy's.
  backend_port="$STORY_PROXY_PORT"
  STORY_PROXY_PORT="$MOCK_API_PORT"
  export MOCK_API_PORT="$backend_port"
fi
fixtures_url="http://127.0.0.1:$((APP_PORT_BASE + 4))"

# start NAME COMMAND... - runs it beside this script, its output in the run's results.
start() {
  local name="$1"
  shift
  (
    trap '' HUP
    exec "$@"
  ) >"$logs/$name.log" 2>&1 </dev/null &
}

# answers NAME PROCESS URL - waits up to ten minutes for any answer at all.
answers() {
  local attempt
  for ((attempt = 1; attempt <= 600; attempt++)); do
    curl -s -m 5 -o /dev/null "$3" && return 0
    kill -0 "$2" 2>/dev/null || break
    sleep 1
  done
  echo "stories-setup: the $1 did not come up; the end of its log:" >&2
  tail -n 40 "$logs/$1.log" >&2
  exit 1
}

# The app's build takes about as long as the backend, and needs nothing of it.
if [ "${STORIES_ADAPTER:-}" = browser ]; then
  start web-app bash "$repo/web/serve.sh"
  web_app=$!
fi
bash "$here/backend.sh" up
start fixtures bash "$repo/user-stories/adapter/fixtures/serve.sh"
answers fixtures "$!" "$fixtures_url"
[ -z "${web_app:-}" ] || answers web-app "$web_app" "http://localhost:$WEB_PREVIEW_PORT"

# Read by the stories, a later step: where the fixtures are, and a folder outside the results
# where each Jest worker keeps one recovery phrase, so a run makes a few wallets on Breez's test
# network and not one for each story.
if [ -n "${GITHUB_ENV:-}" ]; then
  {
    echo "STORY_FIXTURES_URL=$fixtures_url"
    echo "STORY_WALLET_DIR=${RUNNER_TEMP:-/tmp}/story-wallets"
  } >>"$GITHUB_ENV"
fi
