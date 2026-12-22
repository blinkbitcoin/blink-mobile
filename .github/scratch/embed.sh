#!/usr/bin/env bash
# Scratch, never merged: the debug app with its JavaScript compiled and built in.
set -euo pipefail
work="$(mktemp -d)"
mkdir -p "$work/assets" "$work/res" "$WORKFLOWS_OUT/forensics"
time pnpm exec react-native bundle --platform android --dev true --entry-file index.tsx \
  --bundle-output "$work/index.js" --assets-dest "$work/res"
time node_modules/hermes-compiler/hermesc/linux64-bin/hermesc -emit-binary -O -w \
  -out "$work/assets/index.android.bundle" "$work/index.js" 2> /dev/null
ls -l "$work/index.js" "$work/assets/index.android.bundle" | tee "$WORKFLOWS_OUT/forensics/sizes.txt"
cp android/app/build/outputs/apk/debug/app-debug.apk "$work/app.apk"
(cd "$work" && zip -q -0 app.apk assets/index.android.bundle)
tools="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -1)"
"$tools/zipalign" -f -p 4 "$work/app.apk" "$work/aligned.apk"
keytool -genkeypair -keystore "$work/key" -storepass android -keypass android -alias test \
  -keyalg RSA -validity 30 -dname CN=test
"$tools/apksigner" sign --ks "$work/key" --ks-pass pass:android --out "$WORKFLOWS_OUT/embedded.apk" "$work/aligned.apk"
# The only app the runner installs from here on.
cp "$WORKFLOWS_OUT/embedded.apk" android/app/build/outputs/apk/debug/app-debug.apk
