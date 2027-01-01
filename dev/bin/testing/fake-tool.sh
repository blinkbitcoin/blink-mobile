#!/bin/sh
# Every fake tool of the shell script tests is a link to this file (fake-tools.mts): it notes
# how it was called, then does what the test said that tool does, in $FAKES/<name>.sh. One the
# test said nothing about fails, so a script never reaches a tool nobody expected.
name="${0##*/}"

# Adds a line to the calls the test reads back.
record() { printf '%s\n' "$*" >>"$FAKES/calls"; }

# How many times this has been asked for the key, this time included: 1, 2, 3...
turn() {
  count=$(($(cat "$FAKES/turn-$1" 2>/dev/null || echo 0) + 1))
  echo "$count" >"$FAKES/turn-$1"
  echo "$count"
}

record "$name${*:+ $*}"
if [ ! -f "$FAKES/$name.sh" ]; then
  echo "fake $name: not expected here: $*" >&2
  exit 99
fi
# shellcheck source=/dev/null # written by the test
. "$FAKES/$name.sh"
