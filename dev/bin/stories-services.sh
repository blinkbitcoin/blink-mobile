#!/usr/bin/env bash
# test-stories.yml's `services-script`: prints a line for each outside service the user stories
# need that does not answer, and fails if there is one, so an outage reads as one and not as a
# broken story. Only the non-custodial stories in Jest leave the machine: they play the real
# Breez library on its test network. The browser plays that library, and a run without the key
# leaves those stories out (STORIES_WITHOUT).
set -euo pipefail

[ "${STORIES_ADAPTER:-}" = jest ] || exit 0
case " ${STORIES_WITHOUT:-} " in *" credentials:breez "*) exit 0 ;; esac

down=0
for host in 0.spark.lightspark.com 2.spark.flashnet.xyz api.lightspark.com \
  spark-operator.breez.technology datasync.breez.technology; do
  # Any answer will do: these speak gRPC and turn a plain request down. A server error is none.
  status="$(curl -s -m 10 --retry 2 --retry-all-errors -o /dev/null -w '%{http_code}' "https://$host" || true)"
  case "$status" in
    [1-4]??) ;;
    *)
      echo "Breez's test network: $host does not answer"
      down=1
      ;;
  esac
done
exit "$down"
