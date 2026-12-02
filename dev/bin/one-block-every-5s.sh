#!/bin/bash

 set -e

 REPO_ROOT=$(git rev-parse --show-toplevel)

 # The vendored quickstart's helpers; shellcheck does not follow into them.
 # shellcheck source=/dev/null
 source "${REPO_ROOT}/dev/vendor/galoy-quickstart/bin/helpers.sh"

 while true; do
   bitcoin_cli -generate 1
   sleep 5
 done
