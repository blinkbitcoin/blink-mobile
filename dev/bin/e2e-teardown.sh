#!/usr/bin/env bash
# E2E teardown hook (shared-workflows' test-e2e.yml `e2e-teardown-script`): keep the
# local backend's logs with the run's forensics, then stop it and delete its data.
set -euo pipefail
here="$(dirname "${BASH_SOURCE[0]}")"
if [ -n "${WORKFLOWS_OUT:-}" ]; then
  mkdir -p "$WORKFLOWS_OUT"
  DUMP="$WORKFLOWS_OUT/backend.log" bash "$here/backend.sh" dump || true
fi
bash "$here/backend.sh" down
