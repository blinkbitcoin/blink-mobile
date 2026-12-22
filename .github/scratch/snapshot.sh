#!/usr/bin/env bash
# Scratch, never merged: the warm-emulator benchmark on a hosted runner.
set -uo pipefail
bash "$WORKFLOWS_DIR/scripts/e2e/android-emulator.sh" prepare || exit 1
python3 .github/scratch/snapshot-bench.py emulator-5554 "$WORKFLOWS_OUT/embedded.apk" "$WORKFLOWS_OUT/forensics"
