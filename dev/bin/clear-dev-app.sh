#!/usr/bin/env bash
# Clear the debug build's data on ANDROID_SERIAL's device (the only one, when unset), so
# a local E2E run starts from a fresh install, as CI does.
#
# Debug builds share their application ID (com.galoyapp) with the Blink app from the
# Play Store, so a phone plugged in over USB may hold the real app, wallet and all. The
# data is cleared only when the installed app is debuggable: `run-as` works for a
# debuggable app alone, every debug build is one, and a store build never is.
set -euo pipefail

package="com.galoyapp"
log() { printf 'clear-dev-app: %s\n' "$*" >&2; }

if ! adb shell pm path "$package" >/dev/null 2>&1; then
  log "$package is not installed; nothing to clear"
elif adb shell run-as "$package" true >/dev/null 2>&1; then
  adb shell pm clear "$package" >/dev/null
  log "cleared the debug build's data"
else
  log "refusing: the installed $package is not a debug build (the Play Store app?); uninstall it or pick another device with ANDROID_SERIAL"
  exit 1
fi
