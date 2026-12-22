#!/usr/bin/env bash
# Scratch measurement, never merged: runs the flows in flows.txt one at a time on the
# emulator, one Maestro process each, and records how long each takes and what the runner
# has left. A red flow is a result here, not a failure of the job.
set -uo pipefail
root="$PWD"
out="$WORKFLOWS_OUT/forensics"
mkdir -p "$out/flows"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=120000
flow_limit=300
budget=2700
rounds=2

bash "$WORKFLOWS_DIR/scripts/e2e/android-emulator.sh" prepare || exit 1
adb shell am start -W -n com.galoyapp/.MainActivity || exit 1

# Memory, load and disk every 10 s, and every host name looked up while flows run.
(
  while :; do
    printf '%s,%s,%s,%s,%s\n' "$(date +%s)" \
      "$(free -m | awk '/^Mem:/ { print $3 "," $7 }')" \
      "$(free -m | awk '/^Swap:/ { print $3 }')" \
      "$(cut -d' ' -f1 /proc/loadavg)" \
      "$(df -m / | awk 'NR == 2 { print $4 }')"
    sleep 10
  done
) > "$out/samples.csv" 2>/dev/null &
sampler=$!
# shellcheck disable=SC2024 # the file is meant to be this user's, so it can be uploaded
sudo tcpdump -i any -nn -l 'udp dst port 53' > "$out/dns.txt" 2>/dev/null &
free -m > "$out/memory-start.txt"

started=$SECONDS
echo 'flow,exit,wall_s,flow_s,reason' > "$out/flows.csv"
# Every flow once, then every flow again: a flow that changes its result between rounds is unstable.
n=0
total=$(wc -l < "$root/.github/scratch/flows.txt")
if [ "${MAESTRO_MODE:-}" = kept ]; then
  python3 "$root/.github/scratch/kept.py" "$root" "$out" "$rounds" "$budget" "$flow_limit"
else
while IFS= read -r flow <&3; do
  n=$((n + 1))
  round=$(((n - 1) / total + 1))
  if [ $((SECONDS - started)) -ge "$budget" ]; then
    echo "$flow,not-run,0,0,time budget" >> "$out/flows.csv"
    continue
  fi
  scratch="$(mktemp -d)"
  from=$(date +%s%N)
  timeout -k 10 "$flow_limit" maestro test \
    -e APP_ID=com.galoyapp -e "STORY_FIXTURES_URL=$STORY_FIXTURES_URL" -e "STORY_COVERAGE=$STORY_COVERAGE" \
    --format junit --output "$scratch/report.xml" --test-output-dir "$scratch/debug" \
    "$root/.maestro/stories/$flow.yaml" > "$scratch/stdout.txt" 2>&1 < /dev/null
  code=$?
  wall=$(awk -v a="$from" -v b="$(date +%s%N)" 'BEGIN { printf "%.1f", (b - a) / 1e9 }')
  inner=$(sed -n 's/.*<testcase[^>]* time="\([0-9.]*\)".*/\1/p' "$scratch/report.xml" 2>/dev/null | sed -n 1p)
  reason=''
  if [ "$code" -ne 0 ]; then
    reason=$(grep -rhoE 'CommandFailed: .*' "$scratch/debug" 2>/dev/null | tail -1 | tr ',"' '; ' | cut -c1-200)
    [ "$code" -ne 124 ] || reason="deadline ${flow_limit}s; $reason"
  fi
  # Every flow's own command timings, which say where the time goes. Packed, because
  # Maestro names folders after the flow and an artifact path may not hold a colon.
  tar -czf "$out/flows/${flow//\//_}.round-$round.tar.gz" -C "$scratch" . || true
  echo "$flow,$code,$wall,${inner:-0},$reason" | tee -a "$out/flows.csv"
  rm -rf "$scratch"
done 3< <(for _ in $(seq "$rounds"); do cat "$root/.github/scratch/flows.txt"; done)
fi

kill "$sampler" 2>/dev/null
sudo pkill -x tcpdump
free -m > "$out/memory-end.txt"
docker stats --no-stream --format '{{.Name}},{{.MemUsage}},{{.CPUPerc}}' > "$out/containers.csv" 2>/dev/null
ps -eo rss,comm --sort=-rss | sed -n 1,12p > "$out/processes.txt"
if [ -d user-stories/.cache/coverage ]; then
  du -sh user-stories/.cache/coverage > "$out/coverage-size.txt"
fi

{
  echo "### ${VARIANT:-}: $(nproc) CPUs, $(awk '/MemTotal/ { printf "%.1f GB", $2 / 1048576 }' /proc/meminfo)"
  awk -F, 'NR > 1 { c[$2 == "not-run" ? "not run" : ($2 == 0 ? "green" : ($2 == 124 ? "deadline" : "red"))]++ }
    END { for (k in c) printf "- %s: %d\n", k, c[k] }' "$out/flows.csv"
  awk -F, 'NR > 1 && $2 != "not-run" { print $3 }' "$out/flows.csv" | sort -n |
    awk '{ v[NR] = $1; t += $1 } END { if (NR) printf "- wall per flow: median %s s, p90 %s s, max %s s, total %d s\n", v[int((NR + 1) / 2)], v[int(NR * .9 + .5)], v[NR], t }'
  awk -F, 'NR > 1 && $4 > 0 { d += $3 - $4; n++ } END { if (n) printf "- Maestro start and stop per flow: mean %.1f s\n", d / n }' "$out/flows.csv"
  awk -F, 'NR == 1 { a = $3; d = $6 } { if ($2 > u) u = $2; if ($3 < a) a = $3; if ($4 > s) s = $4; if ($5 > l) l = $5; if ($6 < d) d = $6 }
    END { printf "- peak used %d MB, least available %d MB, peak swap %d MB, peak load %s, least disk %d MB\n", u, a, s, l, d }' "$out/samples.csv"
} | tee "$out/summary.md" >> "$GITHUB_STEP_SUMMARY"
cat "$out/summary.md"
exit 0
