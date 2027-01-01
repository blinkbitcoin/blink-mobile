#!/usr/bin/env bash
# Point a device's debug app at this checkout's Metro, and so at its local backend.
#
# Usage: dev/bin/connect.sh android|ios
#   android  on ANDROID_SERIAL's emulator or device (the only one, when unset)
#   ios      on SIMULATOR (default: the booted one)
#   The app is restarted if it is installed, to load from here.
#
# One debug build serves every checkout: it is built for Metro's default port, and
# each checkout runs on its own block of host ports (`pnpm exec ports`,
# docs/local-backend.md). The app is told where this checkout's Metro is, the way
# React Native's dev menu ("Change bundle location") does, and it finds the local
# backend one port above Metro's by itself.
#   Android: the debug_http_host preference. On an emulator 10.0.2.2:<Metro>, the
#            host's loopback reached directly (tools like Maestro clear `adb
#            reverse`); on a USB device localhost:<Metro>, with both ports reversed.
#   iOS:     the RCT_jsLocation default; a simulator shares the Mac's network.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
host=localhost
android_package="com.galoyapp"
ios_bundle_id="io.galoy.bitcoinbeach"

eval "$("$repo/node_modules/.bin/ports" --sh --root "$repo")"

log() { printf 'connect: %s\n' "$*" >&2; }

# Rewrites the app's preferences with debug_http_host set, keeping the rest. The app
# must not be running, or it writes its own copy back over this one.
android_point_at_metro() {
  local prefs="shared_prefs/${android_package}_preferences.xml" current
  host=localhost
  [ "$(adb shell getprop ro.kernel.qemu 2>/dev/null | tr -d '\r')" = 1 ] && host=10.0.2.2
  current="$(adb shell "run-as $android_package cat $prefs 2>/dev/null" | tr -d '\r' || true)"
  current="$(printf '%s\n' "$current" | grep -v 'name="debug_http_host"' | grep -v '^<?xml' | grep -v '^</\?map' || true)"
  {
    printf '%s\n' "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>" '<map>'
    [ -z "$current" ] || printf '%s\n' "$current"
    printf '    <string name="debug_http_host">%s:%s</string>\n' "$host" "$METRO_PORT"
    printf '%s\n' '</map>'
  } | adb shell "run-as $android_package sh -c 'mkdir -p shared_prefs && cat > $prefs'"
}

case "${1:-}" in
  android)
    adb reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT"
    # With the story proxy up (STORY_PROXY_PORT, where `pnpm stories:fixtures` has it listening)
    # the device's backend port leads to it, and it passes everything on to the backend but
    # what a story's network fault breaks.
    adb reverse "tcp:$MOCK_API_PORT" "tcp:${STORY_PROXY_PORT:-$MOCK_API_PORT}"
    if adb shell pm path "$android_package" >/dev/null 2>&1; then
      adb shell am force-stop "$android_package"
      android_point_at_metro
      adb shell am start -n "$android_package/.MainActivity" >/dev/null
      log "${ANDROID_SERIAL:-the device}: $android_package on Metro $host:$METRO_PORT, backend $MOCK_API_PORT"
    else
      log "${ANDROID_SERIAL:-the device}: ports $METRO_PORT and $MOCK_API_PORT reversed; install the app, then run this again"
    fi
    ;;
  ios)
    simulator="${SIMULATOR:-booted}"
    xcrun simctl spawn "$simulator" defaults write "$ios_bundle_id" RCT_jsLocation "localhost:$METRO_PORT"
    if xcrun simctl get_app_container "$simulator" "$ios_bundle_id" >/dev/null 2>&1; then
      xcrun simctl terminate "$simulator" "$ios_bundle_id" >/dev/null 2>&1 || true
      xcrun simctl launch "$simulator" "$ios_bundle_id" >/dev/null
    fi
    log "$simulator: $ios_bundle_id on Metro localhost:$METRO_PORT, backend $MOCK_API_PORT"
    ;;
  *)
    sed -n '2,7p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
