#!/usr/bin/env bash
# E2E setup hook (shared-workflows' test-e2e.yml `e2e-setup-script`, and the local
# `pnpm test:e2e:android`): start the local backend the logged-in flows run against.
# On CI it listens on 8082, which the workflow reverses into the emulator
# (`mock-api-port`); locally on this checkout's own port. docs/local-backend.md.
set -euo pipefail
exec bash "$(dirname "${BASH_SOURCE[0]}")/backend.sh" up
