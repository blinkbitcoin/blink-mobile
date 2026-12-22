#!/usr/bin/env bash
# Scratch, never merged: how long the app takes from its start link to its first screen,
# with its JavaScript loaded three ways, five clean starts each.
set -uo pipefail
out="$WORKFLOWS_OUT/forensics"
mkdir -p "$out"
app=com.galoyapp
apk=android/app/build/outputs/apk/debug/app-debug.apk
echo 'variant,try,load_s,run_s,first_screen_s,total_s' > "$out/starts.csv"

bash "$WORKFLOWS_DIR/scripts/e2e/android-emulator.sh" prepare || exit 1
adb root > /dev/null 2>&1; sleep 3; adb wait-for-device
bash "$WORKFLOWS_DIR/scripts/e2e/android-emulator.sh" reverse

starts() { # starts VARIANT
  local variant="$1" try
  for try in 0 1 2 3 4 5; do # 0 warms up and is not counted
    adb shell am force-stop "$app"
    adb shell pm clear "$app" > /dev/null
    adb logcat -G 16M; adb logcat -c
    adb shell am start -a android.intent.action.VIEW -d blink://dev-login "$app" > /dev/null
    for _ in $(seq 90); do
      adb logcat -d | grep -q '\[nav\]' && break
      sleep 1
    done
    sleep 2
    adb logcat -d > "$out/$variant-$try.log"
    adb exec-out screencap -p > "$out/$variant-$try.png"
    [ "$try" = 0 ] && continue
    python3 - "$out/$variant-$try.log" "$variant" "$try" >> "$out/starts.csv" <<'PY'
import re, sys
marks = {}
for line in open(sys.argv[1], errors='replace'):
    if not re.match(r'\d\d-\d\d \d\d:', line): continue
    h, m, s = line[6:18].split(':'); t = int(h) * 3600 + int(m) * 60 + float(s)
    for name, text in (('link', 'dat=blink://dev-login'), ('js', 'Running "BlinkApp"'), ('ready', 'NavigationContainer onReady'), ('nav', '[nav]')):
        if text in line: marks.setdefault(name, t)
def gap(a, b): return f'{marks[b] - marks[a]:.1f}' if a in marks and b in marks else ''
print(','.join([sys.argv[2], sys.argv[3], gap('link', 'js'), gap('js', 'ready'), gap('ready', 'nav'), gap('link', 'nav')]))
PY
  done
}

adb install -r "$apk" > /dev/null
starts A-as-today
adb shell setprop metro.host localhost
echo "metro.host is $(adb shell getprop metro.host)" | tee "$out/notes.txt"
starts B-localhost
adb shell setprop metro.host "''"

pkill -f 'react-native.*start' ; sleep 2
adb uninstall "$app" > /dev/null
adb install "$WORKFLOWS_OUT/embedded.apk" | tee -a "$out/notes.txt"
starts C-built-in
{ echo '```'; cat "$out/starts.csv"; echo '```'; } | tee -a "$GITHUB_STEP_SUMMARY"
exit 0
