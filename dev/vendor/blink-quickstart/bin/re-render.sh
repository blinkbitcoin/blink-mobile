#!/bin/bash

set -euo pipefail

REPO_ROOT=$(git rev-parse --show-toplevel)
DEV_ROOT_DIR="${REPO_ROOT}/quickstart/dev"

pushd "${REPO_ROOT}/quickstart"

ytt -f vendir > vendir.yml
# Read the pinned commit from the existing checkout, including before it is pushed.
# Git resource credentials are not inherited by task-local HTTPS downloads.
# Restrict this invocation to local Git transport so an unavailable commit fails.
GIT_CONFIG_COUNT=1 \
GIT_CONFIG_KEY_0="url.file://${REPO_ROOT}/.insteadOf" \
GIT_CONFIG_VALUE_0=https://github.com/blinkbitcoin/blink.git \
GIT_ALLOW_PROTOCOL=file \
  vendir sync

ytt -f ./docker-compose.tmpl.yml -f "${DEV_ROOT_DIR}/docker-compose.deps.yml" > docker-compose.yml
