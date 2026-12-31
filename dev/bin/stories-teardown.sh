#!/usr/bin/env bash
# test-stories.yml's `teardown-script`: keeps the local backend's logs beside the stories'
# reports, in the folder that workflow uploads, then stops it (e2e-teardown.sh).
set -euo pipefail
export WORKFLOWS_OUT="${WORKFLOWS_OUT:?the folder the run keeps its results in}/forensics"
exec bash "$(dirname "${BASH_SOURCE[0]}")/e2e-teardown.sh"
